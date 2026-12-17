'use client';
// "Ciudad de tiendas": maqueta ilustrada donde cada ventana encendida es una fracción
// de las tiendas visibles en ese minuto. El cielo cambia con la hora y los repartidores
// recorren la calle. Se puede reproducir el día completo y ver las caídas en vivo.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Incidente } from '@/lib/analitica';
import { etiquetaDia, hora, miles, millones } from './formato';

type Punto = { ts: number; valor: number | null; minimo: number | null };

// generador pseudoaleatorio con semilla: la ciudad siempre se dibuja igual
function azar(semilla: number) {
  return () => {
    semilla |= 0; semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Edificio = { x: number; y: number; w: number; h: number; tono: number; toldo: boolean; ventanas: { x: number; y: number; u: number }[] };

const SUELO = 318;
function construirCiudad(): Edificio[] {
  const r = azar(2026);
  const out: Edificio[] = [];
  let x = 58;
  while (x < 742) {
    const w = 34 + Math.floor(r() * 46);
    const h = 60 + Math.floor(r() * (x > 250 && x < 560 ? 190 : 130));
    const ventanas: Edificio['ventanas'] = [];
    const cols = Math.max(2, Math.floor((w - 10) / 11));
    const filas = Math.floor((h - 30) / 14);
    for (let f = 0; f < filas; f++)
      for (let c = 0; c < cols; c++)
        ventanas.push({ x: x + 6 + c * ((w - 12) / cols), y: SUELO - h + 10 + f * 14, u: r() });
    out.push({ x, y: SUELO - h, w, h, tono: r(), toldo: r() > 0.45, ventanas });
    x += w + 3 + Math.floor(r() * 6);
  }
  return out;
}

// color del cielo según la hora (interpolado entre momentos del día)
const CIELO: [number, string, string][] = [
  [0, '#070b1c', '#141a3a'], [5.5, '#0b1030', '#2a1f4a'], [6.5, '#3b2a5c', '#f08a5d'],
  [8, '#2f5b9a', '#f6b78c'], [12, '#2b6cb8', '#8ec5f0'], [16, '#2a5aa6', '#f3b07c'],
  [18, '#3a2b6b', '#ff7a4a'], [19.5, '#161a45', '#6b3b7a'], [21, '#0a0f28', '#1d2250'], [24, '#070b1c', '#141a3a'],
];
const mezclar = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
function cielo(h: number) {
  for (let i = 0; i < CIELO.length - 1; i++) {
    const [h0, a0, b0] = CIELO[i], [h1, a1, b1] = CIELO[i + 1];
    if (h >= h0 && h <= h1) { const t = (h - h0) / (h1 - h0); return [mezclar(a0, a1, t), mezclar(b0, b1, t)]; }
  }
  return [CIELO[0][1], CIELO[0][2]];
}

export default function Ciudad({ dia, serie, incidentes, picoGlobal, onPreguntar }: {
  dia: string; serie: Punto[]; incidentes: Incidente[]; picoGlobal: number; onPreguntar: () => void;
}) {
  const puntos = useMemo(() => serie.filter((p) => p.valor !== null) as { ts: number; valor: number }[], [serie]);
  const ciudad = useMemo(construirCiudad, []);
  const totalVentanas = useMemo(() => ciudad.reduce((s, b) => s + b.ventanas.length, 0), [ciudad]);
  const inicial = useMemo(() => {
    const inc = incidentes[0];
    const objetivo = inc ? inc.inicioTs - 25 * 60_000 : puntos.reduce((a, b) => (b.valor > a.valor ? b : a), puntos[0]).ts;
    const i = puntos.findIndex((p) => p.ts >= objetivo);
    return i < 0 ? 0 : i;
  }, [puntos, incidentes]);
  const [i, setI] = useState(inicial);
  const [jugando, setJugando] = useState(false);
  const temporizador = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { setI(inicial); setJugando(false); }, [inicial]);
  useEffect(() => {
    if (!jugando) return;
    temporizador.current = setInterval(() => {
      setI((v) => {
        if (v >= puntos.length - 1) { setJugando(false); return v; }
        return Math.min(v + 2, puntos.length - 1);
      });
    }, 45);
    return () => { if (temporizador.current) clearInterval(temporizador.current); };
  }, [jugando, puntos.length]);

  if (!puntos.length) return null;
  const p = puntos[Math.min(i, puntos.length - 1)];
  const fraccion = Math.min(1, p.valor / picoGlobal);
  const local = new Date(p.ts - 5 * 3600_000);
  const h = local.getUTCHours() + local.getUTCMinutes() / 60;
  const [cieloArriba, cieloAbajo] = cielo(h);
  const incActual = incidentes.find((x) => p.ts >= x.inicioTs && p.ts <= x.finTs);
  const repartidores = Math.round(fraccion * 7);
  const solX = 80 + ((h - 6) / 13) * 640;
  const solY = 210 - Math.sin(Math.max(0, Math.min(1, (h - 6) / 13)) * Math.PI) * 170;
  const esDeDia = h >= 6.3 && h <= 18.8;
  const e = etiquetaDia(dia);

  // marcas de incidentes en la línea de tiempo
  const t0 = puntos[0].ts, t1 = puntos.at(-1)!.ts;
  const pos = (ts: number) => ((ts - t0) / (t1 - t0)) * 100;

  return (
    <section className={`ciudad ${incActual ? 'en-incidente' : ''}`} id="ciudad" aria-label="Ciudad de tiendas">
      <div className="ciudad-escena">
        <svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" role="img"
          aria-label={`${miles(p.valor)} tiendas visibles a las ${hora(p.ts)}`}>
          <defs>
            <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={cieloArriba} />
              <stop offset="100%" stopColor={cieloAbajo} />
            </linearGradient>
            <linearGradient id="edificio" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2a3358" />
              <stop offset="100%" stopColor="#151a33" />
            </linearGradient>
            <linearGradient id="base-frente" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2b3150" />
              <stop offset="100%" stopColor="#12152a" />
            </linearGradient>
            <radialGradient id="halo-sol"><stop offset="0%" stopColor={esDeDia ? '#ffd9a0' : '#dfe6ff'} stopOpacity="0.9" /><stop offset="100%" stopColor="#ffd9a0" stopOpacity="0" /></radialGradient>
          </defs>
          <rect width="800" height="400" fill="url(#cielo)" />
          {!esDeDia && Array.from({ length: 40 }, (_, k) => (
            <circle key={k} cx={(k * 197) % 800} cy={(k * 71) % 170} r={k % 3 ? 0.8 : 1.4} fill="#fff" opacity={0.25 + (k % 5) * 0.12} />
          ))}
          <circle cx={esDeDia ? solX : 640} cy={esDeDia ? solY : 70} r="60" fill="url(#halo-sol)" />
          <circle cx={esDeDia ? solX : 640} cy={esDeDia ? solY : 70} r={esDeDia ? 16 : 12} fill={esDeDia ? '#ffe2b0' : '#eef1ff'} />
          {/* montañas lejanas */}
          <path d="M0 250 L90 190 L170 235 L260 170 L360 230 L450 180 L560 240 L660 175 L800 230 L800 330 L0 330Z" fill="#ffffff" opacity="0.05" />

          {/* maqueta: base con grosor, como un modelo a escala */}
          <rect x="0" y="318" width="800" height="82" fill="url(#base-frente)" />
          <rect x="0" y="316" width="800" height="5" fill="#3b4470" />
          <rect x="0" y="336" width="800" height="64" fill="#0a0d1f" opacity="0.55" />

          {ciudad.map((b, k) => (
            <g key={k}>
              {/* volumen 3D: cara lateral y techo */}
              <path d={`M${b.x + b.w} ${b.y} l7 -5 V${SUELO - 5} l-7 5Z`} fill="#0d1126" />
              <path d={`M${b.x} ${b.y} l7 -5 h${b.w} l-7 5Z`} fill="#3a4677" />
              <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="url(#edificio)" opacity={0.8 + b.tono * 0.2} />
              <rect x={b.x} y={b.y} width={b.w} height="3" rx="1.5" fill="#4a5590" opacity="0.6" />
              <g className="ventanas">
                {b.ventanas.map((v, j) => (
                  <rect key={j} x={v.x} y={v.y} width="6" height="7" rx="1.2"
                    className={v.u < fraccion ? (incActual && v.u > fraccion * 0.7 ? 'v v-parpadea' : 'v v-on') : 'v'} />
                ))}
              </g>
              {b.toldo && (
                <path d={`M${b.x + 3} ${SUELO - 14} h${b.w - 6} l-3 7 h-${b.w - 12} z`}
                  className={b.ventanas[0] && b.ventanas[0].u < fraccion ? 'toldo toldo-on' : 'toldo'} />
              )}
            </g>
          ))}

          {/* calle con repartidores */}
          <rect x="0" y="322" width="800" height="14" fill="#1a1f3a" />
          <line x1="30" y1="329" x2="770" y2="329" stroke="#ffffff" strokeOpacity="0.18" strokeDasharray="10 8" />
          {Array.from({ length: repartidores }, (_, k) => (
            <g key={k} className="repartidor" style={{ animationDelay: `${-k * 2.3}s`, animationDuration: `${9 + (k % 3) * 2}s` }}>
              <circle cx="0" cy="329" r="6" fill="#ff5a2c" opacity="0.25" />
              <circle cx="0" cy="329" r="3.2" fill="#ff7a4a" />
            </g>
          ))}
          {incActual && <rect width="800" height="400" className="alarma" />}
        </svg>

        {/* tarjetas de vidrio flotantes */}
        <div className="vidrio ciudad-titulo">
          <span className="sobretitulo">Ciudad de tiendas · {e.semana} {e.numero} feb</span>
          <strong className="reloj">{hora(p.ts)}</strong>
          <span className="cuantas"><b>{miles(p.valor)}</b> tiendas visibles</span>
        </div>
        <div className={`vidrio ciudad-estado ${incActual ? 'mal' : 'bien'}`}>
          <span className="sobretitulo">Estado</span>
          <strong>{incActual ? `Incidente −${incActual.caidaPct}%` : fraccion > 0.15 ? 'Operando' : 'Abriendo / cerrando'}</strong>
          <span>{incActual ? `${incActual.inicio}–${incActual.fin} · ${incActual.duracionMin} min` : `${Math.round(fraccion * 100)}% del pico histórico`}</span>
        </div>
        <div className="vidrio ciudad-leyenda">
          <span><i className="ley-ventana" /> cada ventana ≈ {millones(Math.round(picoGlobal / totalVentanas))} tiendas</span>
          <span><i className="ley-rider" /> repartidores en la calle</span>
        </div>
      </div>

      <div className="ciudad-controles">
        <button className="vidrio-boton primario" onClick={() => { if (i >= puntos.length - 1) setI(0); setJugando((v) => !v); }}>
          {jugando ? <svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg> : <svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" /></svg>}
          {jugando ? 'Pausar' : 'Reproducir el día'}
        </button>
        <div className="linea-tiempo">
          <input type="range" min={0} max={puntos.length - 1} value={i} aria-label="Momento del día"
            onChange={(ev) => { setJugando(false); setI(+ev.target.value); }} />
          {incidentes.map((x) => (
            <span key={x.id} className="marca-incidente" style={{ left: `${pos(x.inicioTs)}%`, width: `${Math.max(0.8, pos(x.finTs) - pos(x.inicioTs))}%` }}
              title={`Incidente ${x.inicio}–${x.fin}`} />
          ))}
          <div className="linea-horas"><span>{hora(t0)}</span><span>{hora((t0 + t1) / 2)}</span><span>{hora(t1)}</span></div>
        </div>
        <button className="vidrio-boton" onClick={onPreguntar}>
          <svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z" /></svg>
          Preguntar
        </button>
      </div>
    </section>
  );
}
