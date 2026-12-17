'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Incidente } from '@/lib/analitica';
import { etiquetaDia, miles, millones } from './formato';
import { GraficaSerie, GraficaPerfil, GraficaPicos } from './Graficas';
import Ciudad from './Ciudad';
import Chat from './Chat';
import { descargarCsv } from '@/lib/csv';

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

// mini gráfica de tendencia para las tarjetas
function Chispa({ valores, color }: { valores: number[]; color: string }) {
  const max = Math.max(...valores), min = Math.min(...valores);
  const pts = valores.map((v, k) => `${(k / (valores.length - 1)) * 100},${28 - ((v - min) / (max - min || 1)) * 24}`).join(' ');
  return (
    <svg className="chispa" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const Icono = {
  tienda: <path d="M4 10l1.5-5h13L20 10M4 10v9h16v-9M4 10c0 1.7 1.3 3 3 3s2.7-1.3 2.7-3c0 1.7 1.3 3 2.3 3s2.3-1.3 2.3-3c0 1.7 1.3 3 2.7 3s3-1.3 3-3M10 19v-4h4v4" />,
  onda: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  alerta: <path d="M12 4l9 16H3zM12 10v4M12 17v.5" />,
  radar: <path d="M12 12l6-6M20 12a8 8 0 1 1-8-8M16 12a4 4 0 1 1-4-4" />,
  casa: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  ciudad: <path d="M3 20V9l5-3v14M8 20V4l7 3v13M15 20v-9l6 2v7M3 20h18" />,
  tiempo: <path d="M3 17l5-6 4 3 5-7 4 4M3 21h18" />,
  barras: <path d="M5 20V10M10 20V4M15 20v-8M20 20v-5" />,
  lista: <path d="M8 6h12M8 12h12M8 18h12M4 6h.5M4 12h.5M4 18h.5" />,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
};
const I = ({ n }: { n: keyof typeof Icono }) => <svg viewBox="0 0 24 24" className="ico" aria-hidden>{Icono[n]}</svg>;

export default function Dashboard({ datos }: { datos: Datos }) {
  const [dia, setDia] = useState<string | null>(null);
  const [desde, setDesde] = useState(6);
  const [hasta, setHasta] = useState(24);
  const [chatAbierto, setChatAbierto] = useState(false);
  const [menuExportar, setMenuExportar] = useState(false);

  useEffect(() => {
    if (window.innerWidth >= 1280) setChatAbierto(true);
    const d = new URLSearchParams(window.location.search).get('dia');
    if (d && datos.dias.some((x) => x.dia === d)) setDia(d);
  }, [datos.dias]);

  const resumen = dia ? datos.dias.find((d) => d.dia === dia)! : null;
  const incidentes = dia ? datos.incidentes.filter((i) => i.dia === dia) : datos.incidentes;
  const peorGlobal = datos.incidentes.reduce((a, b) => (b.caidaPct > a.caidaPct ? b : a));
  const diaCiudad = dia ?? peorGlobal.dia;

  const serie = useMemo(() => {
    const base = dia ? datos.seriePorDia[dia] : datos.serieTotal;
    if (!dia) return base;
    return base.filter((p) => {
      const h = new Date(p.ts - 5 * 3600_000).getUTCHours();
      const hh = h < 6 ? h + 24 : h; // la madrugada pertenece al día operativo anterior
      return hh >= desde && hh < hasta;
    });
  }, [dia, desde, hasta, datos]);

  const completos = datos.dias.filter((d) => d.completo);
  const kpis = useMemo(() => {
    if (resumen) {
      return {
        pico: resumen.pico, picoDet: `a las ${resumen.horaPico}`,
        promedio: resumen.promedio, promedioDet: `${resumen.diaSemana} · ${resumen.desde}–${resumen.hasta}`,
        incidentes: resumen.incidentes, incDet: resumen.incidentes ? `${resumen.minutosEnIncidente} min afectados` : 'día estable',
        cobertura: resumen.coberturaPct, cobDet: `${datos.huecos.filter((h) => h.dia === dia).length} hueco(s) de datos`,
      };
    }
    const prom = Math.round(completos.reduce((s, d) => s + d.promedio, 0) / completos.length);
    const cob = Math.round((datos.dias.reduce((s, d) => s + d.coberturaPct, 0) / datos.dias.length) * 10) / 10;
    const min = Math.round(datos.incidentes.reduce((s, i) => s + i.duracionMin, 0));
    return {
      pico: datos.general.picoMaximo.valor, picoDet: `${datos.general.picoMaximo.dia.slice(8)} feb · ${datos.general.picoMaximo.hora}`,
      promedio: prom, promedioDet: 'promedio de días completos',
      incidentes: datos.incidentes.length, incDet: `${min} min afectados en 11 días`,
      cobertura: cob, cobDet: `${datos.huecos.length} huecos de datos`,
    };
  }, [resumen, datos, dia, completos]);

  // ---------- exportación a CSV (se genera en el navegador) ----------
  const sufijo = dia ?? '1-11-feb-2026';
  async function exportarExcel() {
    setMenuExportar(false);
    const XLSX = await import('xlsx'); // se carga solo cuando se usa
    const libro = XLSX.utils.book_new();
    const hoja = (filas: (string | number)[][], anchos: number[]) => {
      const h = XLSX.utils.aoa_to_sheet(filas);
      h['!cols'] = anchos.map((w) => ({ wch: w }));
      return h;
    };
    XLSX.utils.book_append_sheet(libro, hoja([
      ['Pulso · Disponibilidad de tiendas'],
      ['Métrica', 'synthetic_monitoring_visible_stores'],
      ['Periodo', datos.general.periodo],
      ['Mediciones', datos.general.mediciones],
      ['Pico máximo', datos.general.picoMaximo.valor, `${datos.general.picoMaximo.dia} ${datos.general.picoMaximo.hora}`],
      ['Incidentes', datos.incidentes.length],
      ['Huecos de datos', datos.huecos.length],
    ], [22, 40, 20]), 'Resumen');
    XLSX.utils.book_append_sheet(libro, hoja([
      ['Día', 'Día semana', 'Desde', 'Hasta', 'Pico', 'Hora pico', 'Promedio', 'Cobertura %', 'Incidentes', 'Min. en incidente'],
      ...datos.dias.map((d) => [d.dia, d.diaSemana, d.desde, d.hasta, d.pico, d.horaPico, d.promedio, d.coberturaPct, d.incidentes, d.minutosEnIncidente]),
    ], [12, 12, 8, 8, 12, 10, 12, 12, 11, 16]), 'Por día');
    XLSX.utils.book_append_sheet(libro, hoja([
      ['Día', 'Inicio', 'Fin', 'Duración (min)', 'Nivel previo', 'Mínimo', 'Hora mínimo', 'Caída %', 'Severidad'],
      ...datos.incidentes.map((i) => [i.dia, i.inicio, i.fin, i.duracionMin, i.nivelPrevio, i.minimo, i.horaMinimo, i.caidaPct, i.severidad]),
    ], [12, 8, 8, 14, 13, 12, 12, 10, 10]), 'Incidentes');
    XLSX.utils.book_append_sheet(libro, hoja([
      ['Día', 'Desde', 'Hasta', 'Minutos'],
      ...datos.huecos.map((h) => [h.dia, h.desde, h.hasta, h.minutos]),
    ], [12, 8, 8, 10]), 'Huecos');
    XLSX.utils.book_append_sheet(libro, hoja([
      ['Fecha y hora (Colombia)', 'Tiendas visibles (promedio)', 'Mínimo del intervalo'],
      ...serie.filter((p) => p.valor !== null).map((p) => [new Date(p.ts - 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' '), p.valor!, p.minimo!]),
    ], [22, 26, 20]), dia ? `Serie ${dia.slice(8)} feb` : 'Serie 5 min');
    XLSX.writeFile(libro, `pulso-reporte-${sufijo}.xlsx`);
  }

  function exportarPdf() {
    setMenuExportar(false);
    setChatAbierto(false);
    // espera a que se cierre el chat y se redibujen las gráficas antes de imprimir
    setTimeout(() => window.print(), 450);
  }

  function exportar(tipo: 'dias' | 'incidentes' | 'serie') {
    setMenuExportar(false);
    if (tipo === 'dias') {
      descargarCsv(`pulso-resumen-por-dia.csv`, [
        ['dia', 'dia_semana', 'desde', 'hasta', 'pico', 'hora_pico', 'promedio', 'cobertura_pct', 'incidentes', 'minutos_en_incidente'],
        ...datos.dias.map((d) => [d.dia, d.diaSemana, d.desde, d.hasta, d.pico, d.horaPico, d.promedio, d.coberturaPct, d.incidentes, d.minutosEnIncidente]),
      ]);
    } else if (tipo === 'incidentes') {
      descargarCsv(`pulso-incidentes-${sufijo}.csv`, [
        ['dia', 'inicio', 'fin', 'duracion_min', 'nivel_previo', 'minimo', 'hora_minimo', 'caida_pct', 'severidad'],
        ...incidentes.map((i) => [i.dia, i.inicio, i.fin, i.duracionMin, i.nivelPrevio, i.minimo, i.horaMinimo, i.caidaPct, i.severidad]),
      ]);
    } else {
      descargarCsv(`pulso-serie-${sufijo}.csv`, [
        ['fecha_hora_colombia', 'tiendas_visibles_promedio', 'minimo_del_intervalo'],
        ...serie.filter((p) => p.valor !== null).map((p) => [new Date(p.ts - 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' '), p.valor!, p.minimo!]),
      ]);
    }
  }

  const peor = incidentes.reduce<Incidente | null>((a, b) => (!a || b.caidaPct > a.caidaPct ? b : a), null);
  const saludo = dia ? `${resumen!.diaSemana[0].toUpperCase()}${resumen!.diaSemana.slice(1)} ${Number(dia.slice(8))} de febrero` : '11 días de operación';

  return (
    <div className={`app ${chatAbierto ? 'con-chat' : ''}`}>
      <div className="fondo" aria-hidden />

      {/* ---------- menú lateral ---------- */}
      <nav className="lateral" aria-label="Secciones">
        <div className="marca">
          <span className="marca-icono"><I n="onda" /></span>
          <div><strong>Pulso</strong><small>Disponibilidad de tiendas</small></div>
        </div>
        <a href="#inicio" className="nav activo"><I n="casa" /> Resumen</a>
        <a href="#ciudad" className="nav"><I n="ciudad" /> Ciudad en vivo</a>
        <a href="#tiempo" className="nav"><I n="tiempo" /> Línea de tiempo</a>
        <a href="#patrones" className="nav"><I n="barras" /> Patrones</a>
        <a href="#incidentes" className="nav"><I n="lista" /> Incidentes {datos.incidentes.length > 0 && <span className="nav-badge">{datos.incidentes.length}</span>}</a>
        <button className="nav" onClick={() => setChatAbierto((v) => !v)}><I n="chat" /> Pulso IA <span className="nav-ia">IA</span></button>
        <div className="lateral-tarjeta">
          <span className="lt-brillo" aria-hidden />
          <strong>El LLM no calcula</strong>
          <p>Pulso IA decide qué función llamar; las cifras salen de 67.141 mediciones reales.</p>
          <button onClick={() => setChatAbierto(true)}>Abrir Pulso IA</button>
        </div>
      </nav>

      <main className="principal" id="inicio">
        <div className="solo-impresion encabezado-reporte">
          <strong>Pulso · Reporte de disponibilidad de tiendas</strong>
          <span>{dia ? `Día ${dia}` : '1 al 11 de febrero de 2026'} · métrica synthetic_monitoring_visible_stores · hora de Colombia</span>
        </div>
        <header className="cabecera">
          <div>
            <span className="sobretitulo">Monitoreo sintético · 1–11 feb 2026 · hora de Colombia</span>
            <h1>{saludo}</h1>
          </div>
          <div className="cabecera-meta">
            <span className="vivo"><i /> {miles(datos.general.mediciones)} mediciones · cada 10 s</span>
            <div className="exportar">
              <button className="boton-sec" onClick={() => setMenuExportar((v) => !v)} aria-expanded={menuExportar}>
                <svg viewBox="0 0 24 24" className="ico" aria-hidden><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg> Exportar
              </button>
              {menuExportar && (
                <div className="exportar-menu" role="menu">
                  <button role="menuitem" onClick={exportarPdf}>Reporte PDF con gráficas<small>Elige «Guardar como PDF» al imprimir</small></button>
                  <button role="menuitem" onClick={exportarExcel}>Excel completo<small>XLSX · 5 hojas</small></button>
                  <hr />
                  <button role="menuitem" onClick={() => exportar('dias')}>Resumen por día<small>CSV · 11 días</small></button>
                  <button role="menuitem" onClick={() => exportar('incidentes')}>Incidentes<small>CSV · {dia ? `del ${dia.slice(8)} feb` : 'todo el periodo'}</small></button>
                  <button role="menuitem" onClick={() => exportar('serie')}>Serie de tiempo<small>CSV · {dia ? 'por minuto, franja elegida' : 'cada 5 minutos'}</small></button>
                </div>
              )}
            </div>
            <button className="boton-chat" onClick={() => setChatAbierto((v) => !v)}>
              <I n="chat" /> {chatAbierto ? 'Cerrar asistente' : 'Preguntar a Pulso IA'}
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
                  className={`dia ${dia === d.dia ? 'activo' : ''}`}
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

        {/* ---------- ciudad en vivo ---------- */}
        <Ciudad dia={diaCiudad} serie={datos.seriePorDia[diaCiudad]} incidentes={datos.incidentes.filter((x) => x.dia === diaCiudad)}
          picoGlobal={datos.general.picoMaximo.valor} onPreguntar={() => setChatAbierto(true)} />
        {!dia && <p className="nota-ciudad">Mostrando el {Number(peorGlobal.dia.slice(8))} de febrero, el día del peor incidente. Elige otro día arriba para recorrerlo.</p>}

        {/* ---------- KPIs ---------- */}
        <section className="kpis">
          <article className="kpi k-naranja">
            <span className="kpi-icono"><I n="tienda" /></span>
            <div className="kpi-texto">
              <span className="kpi-titulo">Pico de tiendas visibles</span>
              <strong>{millones(kpis.pico)}</strong>
              <span className="kpi-det">{miles(kpis.pico)} · {kpis.picoDet}</span>
            </div>
            <Chispa valores={completos.map((d) => d.pico)} color="#ff9a6b" />
          </article>
          <article className="kpi k-azul">
            <span className="kpi-icono"><I n="onda" /></span>
            <div className="kpi-texto">
              <span className="kpi-titulo">Promedio visible</span>
              <strong>{millones(kpis.promedio)}</strong>
              <span className="kpi-det">{kpis.promedioDet}</span>
            </div>
            <Chispa valores={completos.map((d) => d.promedio)} color="#7fb2ff" />
          </article>
          <article className={`kpi ${kpis.incidentes ? 'k-rosa' : 'k-verde'}`}>
            <span className="kpi-icono"><I n="alerta" /></span>
            <div className="kpi-texto">
              <span className="kpi-titulo">Incidentes de caída</span>
              <strong>{kpis.incidentes}</strong>
              <span className="kpi-det">{kpis.incDet}</span>
            </div>
            <Chispa valores={datos.dias.map((d) => d.minutosEnIncidente)} color="#ff8fb0" />
          </article>
          <article className="kpi k-violeta">
            <span className="kpi-icono"><I n="radar" /></span>
            <div className="kpi-texto">
              <span className="kpi-titulo">Cobertura del monitoreo</span>
              <strong>{kpis.cobertura}%</strong>
              <span className="kpi-det">{kpis.cobDet}</span>
            </div>
            <Chispa valores={datos.dias.map((d) => d.coberturaPct)} color="#b79bff" />
          </article>
        </section>

        {/* ---------- gráfica principal ---------- */}
        <section className="panel panel-serie" id="tiempo">
          <div className="panel-cab">
            <div>
              <h2><I n="tiempo" /> Tiendas visibles en el tiempo</h2>
              <p>{dia ? 'Promedio por minuto' : 'Promedio cada 5 minutos'} · franjas rojas = incidentes, rayadas = huecos sin datos</p>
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

        <div className="rejilla" id="patrones">
          <section className="panel">
            <div className="panel-cab">
              <div>
                <h2><I n="barras" /> Tiendas visibles por hora</h2>
                <p>{dia ? `Promedio por hora del ${dia.slice(8)} feb frente al promedio de los 11 días` : 'Promedio de los 11 días por hora del día'}</p>
              </div>
            </div>
            <GraficaPerfil general={datos.perfilGeneral} delDia={dia ? datos.perfilPorDia[dia] : null} />
          </section>
          <section className="panel">
            <div className="panel-cab">
              <div>
                <h2><I n="tienda" /> Pico diario</h2>
                <p>Toca una barra para ver ese día · el 11 feb termina a las 15:00</p>
              </div>
            </div>
            <GraficaPicos dias={datos.dias} seleccionado={dia} onElegir={setDia} />
          </section>
        </div>

        {/* ---------- tablas ---------- */}
        <div className="rejilla" id="incidentes">
          <section className="panel">
            <div className="panel-cab"><div><h2><I n="alerta" /> Incidentes detectados</h2><p>{incidentes.length ? 'Ordenados por gravedad · toca uno para verlo' : 'Sin caídas bruscas en este filtro'}</p></div></div>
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
            <div className="panel-cab"><div><h2><I n="lista" /> Resumen por día</h2><p>Toca una fila para filtrar</p></div></div>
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
          <I n="chat" />
        </button>
      )}
    </div>
  );
}
