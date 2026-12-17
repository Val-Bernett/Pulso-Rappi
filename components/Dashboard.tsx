'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Incidente } from '@/lib/analitica';
import { etiquetaDia, miles, millones } from './formato';
import { GraficaSerie, GraficaPerfil, GraficaPicos } from './Graficas';
import Chat from './Chat';

type ResumenDia = {
  dia: string; diaSemana: string; desde: string; hasta: string; pico: number; horaPico: string;
  promedio: number; minimoFranja11a21: number; horaMinimoFranja: string; coberturaPct: number;
  completo: boolean; mediciones: number; incidentes: number; minutosEnIncidente: number;
};
type PuntoSerie = { ts: number; valor: number | null; minimo: number | null };
type Hueco = { dia: string; desde: string; hasta: string; minutos: number };

export type Datos = {
  dias: ResumenDia[];
  incidentes: Incidente[];
  huecos: Hueco[];
  general: { periodo: string; mediciones: number; picoMaximo: { valor: number; dia: string; hora: string }; promedioPicoDiario: number };
  serieTotal: PuntoSerie[];
  seriePorDia: Record<string, PuntoSerie[]>;
  perfilGeneral: { hora: number; promedio: number }[];
  perfilPorDia: Record<string, { hora: number; promedio: number }[]>;
};

export default function Dashboard({ datos }: { datos: Datos }) {
  const [dia, setDia] = useState<string | null>(null);
  const [desde, setDesde] = useState(6);
  const [hasta, setHasta] = useState(24);
  const [chatAbierto, setChatAbierto] = useState(false);
  // En pantallas grandes el asistente empieza abierto, al lado del dashboard
  useEffect(() => {
    if (window.innerWidth >= 1100) setChatAbierto(true);
    const d = new URLSearchParams(window.location.search).get('dia');
    if (d && datos.dias.some((x) => x.dia === d)) setDia(d);
  }, [datos.dias]);

  const resumen = dia ? datos.dias.find((d) => d.dia === dia)! : null;
  const incidentes = dia ? datos.incidentes.filter((i) => i.dia === dia) : datos.incidentes;

  const serie = useMemo(() => {
    const base = dia ? datos.seriePorDia[dia] : datos.serieTotal;
    if (!dia) return base;
    // filtro por franja horaria (hora de Colombia, UTC-5)
    return base.filter((p) => {
      const h = new Date(p.ts - 5 * 3600_000).getUTCHours();
      const hh = h < 6 ? h + 24 : h; // la madrugada pertenece al día operativo anterior
      return hh >= desde && hh < hasta;
    });
  }, [dia, desde, hasta, datos]);

  const kpis = useMemo(() => {
    if (resumen) {
      return {
        pico: resumen.pico, picoDet: `a las ${resumen.horaPico}`,
        promedio: resumen.promedio, promedioDet: `${resumen.diaSemana} · ${resumen.desde}–${resumen.hasta}`,
        incidentes: resumen.incidentes, incDet: resumen.incidentes ? `${resumen.minutosEnIncidente} min afectados` : 'día estable',
        cobertura: resumen.coberturaPct,
      };
    }
    const completos = datos.dias.filter((d) => d.completo);
    const prom = Math.round(completos.reduce((s, d) => s + d.promedio, 0) / completos.length);
    const cob = Math.round((datos.dias.reduce((s, d) => s + d.coberturaPct, 0) / datos.dias.length) * 10) / 10;
    const min = Math.round(datos.incidentes.reduce((s, i) => s + i.duracionMin, 0));
    return {
      pico: datos.general.picoMaximo.valor, picoDet: `${datos.general.picoMaximo.dia.slice(8)} feb · ${datos.general.picoMaximo.hora}`,
      promedio: prom, promedioDet: 'promedio de días completos',
      incidentes: datos.incidentes.length, incDet: `${min} min afectados en 11 días`,
      cobertura: cob,
    };
  }, [resumen, datos]);

  const peor = incidentes.reduce<Incidente | null>((a, b) => (!a || b.caidaPct > a.caidaPct ? b : a), null);

  return (
    <div className={`app ${chatAbierto ? 'con-chat' : ''}`}>
      <div className="fondo" aria-hidden />
      <main className="principal">
        <header className="cabecera">
          <div className="marca">
            <svg viewBox="0 0 64 64" className="marca-icono" aria-hidden>
              <path d="M8 36h12l6-14 8 24 6-16 4 6h12" />
            </svg>
            <div>
              <h1>Pulso</h1>
              <p>Disponibilidad de tiendas · 1–11 feb 2026 · hora de Colombia</p>
            </div>
          </div>
          <div className="cabecera-meta">
            <span className="vivo"><i /> {miles(datos.general.mediciones)} mediciones cada 10 s</span>
            <button className="boton-chat" onClick={() => setChatAbierto((v) => !v)}>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M4 5h16v11H9l-5 4z" /></svg>
              {chatAbierto ? 'Cerrar asistente' : 'Preguntar a Pulso IA'}
            </button>
          </div>
        </header>

        {/* ---------- filtros ---------- */}
        <section className="filtros" aria-label="Filtros">
          <div className="dias" role="tablist">
            <button role="tab" aria-selected={!dia} className={`dia ${!dia ? 'activo' : ''}`} onClick={() => setDia(null)}>
              <span className="dia-sem">Todo</span><span className="dia-num">11d</span>
            </button>
            {datos.dias.map((d) => {
              const e = etiquetaDia(d.dia);
              return (
                <button key={d.dia} role="tab" aria-selected={dia === d.dia}
                  className={`dia ${dia === d.dia ? 'activo' : ''} ${d.incidentes ? 'con-incidente' : ''}`}
                  onClick={() => setDia(d.dia)} title={d.incidentes ? `${d.incidentes} incidente(s)` : 'Sin incidentes'}>
                  <span className="dia-sem">{e.semana}</span><span className="dia-num">{e.numero}</span>
                  {d.incidentes > 0 && <span className="dia-alerta" aria-label="con incidentes">!</span>}
                </button>
              );
            })}
          </div>
          {dia && (
            <div className="franja">
              <label>Desde
                <select value={desde} onChange={(e) => setDesde(+e.target.value)}>
                  {Array.from({ length: 18 }, (_, i) => i + 6).map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                </select>
              </label>
              <label>Hasta
                <select value={hasta} onChange={(e) => setHasta(+e.target.value)}>
                  {Array.from({ length: 19 }, (_, i) => i + 7).map((h) => <option key={h} value={h}>{h >= 24 ? 'cierre' : `${String(h).padStart(2, '0')}:00`}</option>)}
                </select>
              </label>
            </div>
          )}
        </section>

        {/* ---------- KPIs ---------- */}
        <section className="kpis">
          <article className="kpi kpi-hero">
            <span className="kpi-titulo">Pico de tiendas visibles</span>
            <strong>{millones(kpis.pico)}</strong>
            <span className="kpi-det">{miles(kpis.pico)} · {kpis.picoDet}</span>
          </article>
          <article className="kpi">
            <span className="kpi-titulo">Promedio visible</span>
            <strong>{millones(kpis.promedio)}</strong>
            <span className="kpi-det">{kpis.promedioDet}</span>
          </article>
          <article className={`kpi ${kpis.incidentes ? 'kpi-alerta' : 'kpi-ok'}`}>
            <span className="kpi-titulo">Incidentes de caída</span>
            <strong>{kpis.incidentes}</strong>
            <span className="kpi-det">{kpis.incDet}</span>
          </article>
          <article className="kpi">
            <span className="kpi-titulo">Cobertura del monitoreo</span>
            <strong>{kpis.cobertura}%</strong>
            <span className="kpi-det">{dia ? `${datos.huecos.filter((h) => h.dia === dia).length} hueco(s) de datos` : `${datos.huecos.length} huecos de datos`}</span>
          </article>
        </section>

        {/* ---------- gráfica principal ---------- */}
        <section className="panel panel-serie">
          <div className="panel-cab">
            <div>
              <h2>Tiendas visibles en el tiempo</h2>
              <p>{dia ? 'Promedio por minuto' : 'Promedio cada 5 minutos'} · las franjas rojas son incidentes, las grises son huecos sin datos</p>
            </div>
            {peor && (
              <button className="chip-incidente" onClick={() => setDia(peor.dia)}>
                Peor caída: −{peor.caidaPct}% · {peor.dia.slice(8)} feb {peor.inicio}
              </button>
            )}
          </div>
          <GraficaSerie serie={serie} incidentes={incidentes} huecos={dia ? datos.huecos.filter((h) => h.dia === dia) : datos.huecos} porDia={!!dia} />
          <p className="nota">Cada noche las tiendas visibles bajan de forma natural al cerrar (22:00–00:00): eso no se cuenta como incidente. Un incidente es una caída de más de 12% en 5 minutos que luego se recupera.</p>
        </section>

        <div className="rejilla">
          <section className="panel">
            <div className="panel-cab">
              <div>
                <h2>Tiendas visibles por hora</h2>
                <p>{dia ? `Promedio por hora del ${dia.slice(8)} feb frente al promedio de los 11 días` : 'Promedio de los 11 días por hora del día'}</p>
              </div>
            </div>
            <GraficaPerfil general={datos.perfilGeneral} delDia={dia ? datos.perfilPorDia[dia] : null} />
          </section>
          <section className="panel">
            <div className="panel-cab">
              <div>
                <h2>Pico diario</h2>
                <p>Toca una barra para ver ese día · el 11 feb termina a las 15:00</p>
              </div>
            </div>
            <GraficaPicos dias={datos.dias} seleccionado={dia} onElegir={setDia} />
          </section>
        </div>

        {/* ---------- tablas ---------- */}
        <div className="rejilla">
          <section className="panel">
            <div className="panel-cab"><div><h2>Incidentes detectados</h2><p>{incidentes.length ? 'Ordenados por gravedad' : 'Sin caídas bruscas en este filtro'}</p></div></div>
            {incidentes.length ? (
              <ul className="incidentes">
                {[...incidentes].sort((a, b) => b.caidaPct - a.caidaPct).map((i) => (
                  <li key={i.id} className={`sev-${i.severidad === 'crítica' ? 'critica' : i.severidad}`} onClick={() => setDia(i.dia)}>
                    <span className="sev">{i.severidad}</span>
                    <div className="inc-cuerpo">
                      <strong>{etiquetaDia(i.dia).semana} {i.dia.slice(8)} feb · {i.inicio}–{i.fin}</strong>
                      <span>De {millones(i.nivelPrevio)} a {millones(i.minimo)} ({i.horaMinimo}) · {i.duracionMin} min{i.nota ? ' · incluye hueco de datos' : ''}</span>
                    </div>
                    <span className="inc-caida">−{i.caidaPct}%</span>
                  </li>
                ))}
              </ul>
            ) : <div className="vacio">Este día no tuvo caídas bruscas.</div>}
          </section>
          <section className="panel">
            <div className="panel-cab"><div><h2>Resumen por día</h2><p>Toca una fila para filtrar</p></div></div>
            <div className="tabla-scroll">
              <table className="tabla">
                <thead><tr><th>Día</th><th>Pico</th><th>Hora</th><th>Promedio</th><th>Cobertura</th><th>Inc.</th></tr></thead>
                <tbody>
                  {datos.dias.map((d) => (
                    <tr key={d.dia} className={dia === d.dia ? 'fila-activa' : ''} onClick={() => setDia(d.dia)}>
                      <td>{etiquetaDia(d.dia).semana} {d.dia.slice(8)}</td>
                      <td>{millones(d.pico)}</td>
                      <td>{d.horaPico}</td>
                      <td>{millones(d.promedio)}</td>
                      <td>{d.coberturaPct}%</td>
                      <td>{d.incidentes ? <span className="pill-rojo">{d.incidentes}</span> : <span className="pill-ok">0</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <footer className="pie">
          Datos: métrica <code>synthetic_monitoring_visible_stores</code>, 201 exportes unidos y sin duplicados. Hecho por Valery Teheran Bernett.
        </footer>
      </main>

      <Chat abierto={chatAbierto} onCerrar={() => setChatAbierto(false)} diaSeleccionado={dia} />
      {!chatAbierto && (
        <button className="chat-flotante" onClick={() => setChatAbierto(true)} aria-label="Abrir asistente">
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 5h16v11H9l-5 4z" /></svg>
        </button>
      )}
    </div>
  );
}
