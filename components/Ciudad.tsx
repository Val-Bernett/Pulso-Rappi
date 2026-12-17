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

type Edificio = {
  x: number; y: number; w: number; h: number; tono: number; toldo: boolean;
  retiro: number; antena: boolean; ventanas: { x: number; y: number; u: number }[];
};

const SUELO = 300;   // donde se apoyan los edificios
const AGUA = 316;    // inicio del agua (reflejo)
function construirCiudad(): Edificio[] {
  const r = azar(2026);
  const out: Edificio[] = [];
  let x = 40;
  while (x < 770) {
    const w = 30 + Math.floor(r() * 40);
    const centro = x > 230 && x < 580;
    const h = 50 + Math.floor(r() * (centro ? 175 : 115));
    const retiro = h > 140 && r() > 0.4 ? 5 + Math.floor(r() * 6) : 0; // remate escalonado
    const ventanas: Edificio['ventanas'] = [];
    const cols = Math.max(2, Math.floor((w - 8) / 9));
    const filas = Math.floor((h - 26) / 11);
    for (let f = 0; f < filas; f++)
      for (let c = 0; c < cols; c++)
        ventanas.push({ x: x + 5 + c * ((w - 10) / cols), y: SUELO - h + 12 + f * 11, u: r() });
    out.push({ x, y: SUELO - h, w, h, tono: r(), toldo: r() > 0.5, retiro, antena: h > 180, ventanas });
    x += w + 4 + Math.floor(r() * 7);
  }
  return out;
}

// fila de edificios lejanos: solo siluetas con pocas luces, para dar profundidad
function construirFondo() {
  const r = azar(77);
  const out: { x: number; y: number; w: number; luces: { x: number; y: number; u: number }[] }[] = [];
  let x = 0;
  while (x < 800) {
    const w = 22 + Math.floor(r() * 34), h = 40 + Math.floor(r() * 120);
    const luces = Array.from({ length: Math.floor(h / 14) }, () => ({ x: x + 3 + r() * (w - 6), y: SUELO - h + 6 + r() * (h - 12), u: r() }));
    out.push({ x, y: SUELO - h, w, luces });
    x += w + 2;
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
  const fondo = useMemo(construirFondo, []);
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
      <div className="ciudad-maqueta">
      <div className="ciudad-escena">
        <svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" role="img"
          aria-label={`${miles(p.valor)} tiendas visibles a las ${hora(p.ts)}`}>
          <defs>
            <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={cieloArriba} />
              <stop offset="75%" stopColor={cieloAbajo} />
            </linearGradient>
            <linearGradient id="edificio" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2c375f" />
              <stop offset="55%" stopColor="#1a2142" />
              <stop offset="100%" stopColor="#11162e" />
            </linearGradient>
            <linearGradient id="fachada-brillo" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.10" />
              <stop offset="35%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="neblina" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={cieloAbajo} stopOpacity="0" />
              <stop offset="100%" stopColor={cieloAbajo} stopOpacity="0.55" />
            </linearGradient>
            <linearGradient id="agua" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0d1430" />
              <stop offset="100%" stopColor="#05081a" />
            </linearGradient>
            <linearGradient id="reflejo-mascara" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id="mascara-agua"><rect x="0" y={AGUA} width="800" height={400 - AGUA} fill="url(#reflejo-mascara)" /></mask>
            <filter id="desenfoque"><feGaussianBlur stdDeviation="1.6 2.4" /></filter>
            <radialGradient id="halo-sol"><stop offset="0%" stopColor={esDeDia ? '#ffe1b0' : '#dfe6ff'} stopOpacity="0.85" /><stop offset="100%" stopColor="#ffd9a0" stopOpacity="0" /></radialGradient>
            <radialGradient id="resplandor" cx="50%" cy="100%" r="60%">
              <stop offset="0%" stopColor="#ffb070" stopOpacity={0.35 * fraccion} />
              <stop offset="100%" stopColor="#ffb070" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width="800" height="400" fill="url(#cielo)" />
          {!esDeDia && Array.from({ length: 50 }, (_, k) => (
            <circle key={k} cx={(k * 197) % 800} cy={(k * 71) % 190} r={k % 4 ? 0.7 : 1.3} fill="#fff" opacity={0.2 + (k % 5) * 0.12} />
          ))}
          <circle cx={esDeDia ? solX : 640} cy={esDeDia ? solY : 70} r="70" fill="url(#halo-sol)" />
          <circle cx={esDeDia ? solX : 640} cy={esDeDia ? solY : 70} r={esDeDia ? 15 : 11} fill={esDeDia ? '#fff0d4' : '#eef1ff'} />
          {/* resplandor de la ciudad: más tiendas visibles = más luz en el cielo */}
          <rect x="0" y="80" width="800" height={SUELO - 80} fill="url(#resplandor)" />

          {/* horizonte lejano */}
          <g opacity="0.55">
            {fondo.map((b, k) => (
              <g key={k}>
                <rect x={b.x} y={b.y} width={b.w} height={SUELO - b.y} fill="#1b2347" opacity="0.6" />
                {b.luces.map((l, j) => l.u < fraccion * 0.8 && <rect key={j} x={l.x} y={l.y} width="2.2" height="2.2" fill="#ffd9a3" opacity="0.7" />)}
              </g>
            ))}
          </g>
          <rect x="0" y="150" width="800" height={SUELO - 150} fill="url(#neblina)" />

          <g id="urbe">
            {ciudad.map((b, k) => (
              <g key={k}>
                {b.antena && (
                  <>
                    <line x1={b.x + b.w / 2} y1={b.y - 4} x2={b.x + b.w / 2} y2={b.y - 26} stroke="#55608f" strokeWidth="1.2" />
                    <circle cx={b.x + b.w / 2} cy={b.y - 27} r="1.8" className="luz-antena" />
                  </>
                )}
                {b.retiro > 0 && (
                  <rect x={b.x + b.retiro} y={b.y - 12} width={b.w - b.retiro * 2} height="13" fill="#232c52" />
                )}
                <path d={`M${b.x + b.w} ${b.y} l6 -4 V${SUELO - 4} l-6 4Z`} fill="#0b0f24" />
                <path d={`M${b.x} ${b.y} l6 -4 h${b.w} l-6 4Z`} fill="#3c4778" />
                <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="url(#edificio)" opacity={0.85 + b.tono * 0.15} />
                <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="url(#fachada-brillo)" />
                <g className="ventanas">
                  {b.ventanas.map((v, j) => (
                    <rect key={j} x={v.x} y={v.y} width="4" height="6" rx="0.8"
                      className={v.u < fraccion ? (incActual && v.u > fraccion * 0.7 ? 'v v-parpadea' : v.u < fraccion * 0.18 ? 'v v-on v-fria' : 'v v-on') : 'v'} />
                  ))}
                </g>
                {b.toldo && (
                  <path d={`M${b.x + 3} ${SUELO - 11} h${b.w - 6} l-2 5 h-${b.w - 10} z`}
                    className={b.ventanas[0] && b.ventanas[0].u < fraccion ? 'toldo toldo-on' : 'toldo'} />
                )}
              </g>
            ))}
          </g>

          {/* malecón con repartidores */}
          <rect x="0" y={SUELO} width="800" height={AGUA - SUELO} fill="#151b38" />
          <rect x="0" y={SUELO} width="800" height="1.2" fill="#7f8cc4" opacity="0.5" />
          <line x1="0" y1={SUELO + 8} x2="800" y2={SUELO + 8} stroke="#ffffff" strokeOpacity="0.14" strokeDasharray="8 7" />
          {Array.from({ length: repartidores }, (_, k) => (
            <g key={k} className="repartidor" style={{ animationDelay: `${-k * 2.3}s`, animationDuration: `${10 + (k % 3) * 2}s` }}>
              <circle cx="0" cy={SUELO + 8} r="5" fill="#ff5a2c" opacity="0.25" />
              <circle cx="0" cy={SUELO + 8} r="2.6" fill="#ff8a5c" />
            </g>
          ))}

          {/* agua con el reflejo de la ciudad */}
          <rect x="0" y={AGUA} width="800" height={400 - AGUA} fill="url(#agua)" />
          <g mask="url(#mascara-agua)">
            <use href="#urbe" transform={`translate(0 ${AGUA * 2 - 4}) scale(1 -1)`} filter="url(#desenfoque)" />
          </g>
          {Array.from({ length: 9 }, (_, k) => (
            <line key={k} className="ola" x1={(k * 113) % 760} x2={((k * 113) % 760) + 30 + (k % 3) * 18}
              y1={AGUA + 10 + k * 8} y2={AGUA + 10 + k * 8} style={{ animationDelay: `${-k * 0.7}s` }} />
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

      <div className="ciudad-base" aria-hidden />
      </div>
      <div className="ciudad-sombra" aria-hidden />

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
