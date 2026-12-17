// Motor de análisis: todas las cifras del dashboard y del chatbot salen de aquí.
// El modelo de lenguaje nunca calcula: solo decide qué función llamar.
import datos from '@/data/serie.json';

export type Punto = [number, number]; // [epoch ms, tiendas visibles]

const SERIE = datos.puntos as Punto[];
const SERIE_TS = new Set(SERIE.map((p) => p[0]));
const OFFSET_MS = -5 * 3600 * 1000; // Bogotá: UTC-5 todo el año (sin horario de verano)
const PASO_MS = 10_000;

// ---------- utilidades de fecha (hora de Colombia) ----------
const local = (ts: number) => new Date(ts + OFFSET_MS);
// Día operativo: la operación va de ~06:00 a ~00:06, así que lo de la madrugada cuenta para el día anterior.
export const diaDe = (ts: number) => local(ts - 6 * 3600 * 1000).toISOString().slice(0, 10);
export const horaDe = (ts: number) => local(ts).getUTCHours();
export const horaTexto = (ts: number) => local(ts).toISOString().slice(11, 16);
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const diaSemana = (dia: string) => DIAS_SEMANA[new Date(dia + 'T12:00:00Z').getUTCDay()];
const aTs = (dia: string, hhmm: string) => Date.parse(`${dia}T${hhmm.length === 5 ? hhmm + ':00' : hhmm}-05:00`);

const redondear = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- índices ----------
const PORDIA = new Map<string, Punto[]>();
for (const p of SERIE) {
  const d = diaDe(p[0]);
  if (!PORDIA.has(d)) PORDIA.set(d, []);
  PORDIA.get(d)!.push(p);
}
export const DIAS = [...PORDIA.keys()].filter((d) => (PORDIA.get(d)!.length > 100));

function puntosDe(dia?: string): Punto[] {
  if (!dia) return SERIE;
  const p = PORDIA.get(dia);
  if (!p) throw new Error(`No hay datos para ${dia}. Días disponibles: ${DIAS.join(', ')}`);
  return p;
}

// ---------- huecos (períodos sin datos) ----------
export function huecos(minSegundos = 60) {
  const out: { dia: string; desde: string; hasta: string; minutos: number }[] = [];
  for (let i = 1; i < SERIE.length; i++) {
    const delta = SERIE[i][0] - SERIE[i - 1][0];
    const mismoDia = diaDe(SERIE[i][0]) === diaDe(SERIE[i - 1][0]);
    if (mismoDia && delta > minSegundos * 1000) {
      out.push({
        dia: diaDe(SERIE[i - 1][0]),
        desde: horaTexto(SERIE[i - 1][0]),
        hasta: horaTexto(SERIE[i][0]),
        minutos: redondear(delta / 60000),
      });
    }
  }
  return out;
}

// ---------- incidentes: caídas bruscas de tiendas visibles ----------
export type Incidente = {
  id: string;
  dia: string;
  inicio: string;
  fin: string;
  inicioTs: number;
  finTs: number;
  duracionMin: number;
  nivelPrevio: number;
  minimo: number;
  horaMinimo: string;
  caidaPct: number;
  tiendasPerdidas: number;
  severidad: 'crítica' | 'alta' | 'media';
  nota?: string;
};

/**
 * Detecta caídas: un punto cae más de `umbralPct` respecto al máximo de los
 * 5 minutos anteriores. Solo es incidente si después las tiendas se RECUPERAN
 * (vuelven a estar a menos de la mitad del umbral del nivel previo) en menos de 3 h.
 * Si nunca se recuperan, es el cierre normal de la noche, no un incidente.
 */
export function incidentes(umbralPct = 12, dia?: string): Incidente[] {
  const dias = dia ? [dia] : DIAS;
  return dias.flatMap((d) => detectar(puntosDe(d), umbralPct, 300_000));
}

/** El algoritmo de detección, aplicable a cualquier serie (también a un archivo subido). */
export function detectar(p: Punto[], umbralPct = 12, nivelMinimo = 300_000): Incidente[] {
  const u = umbralPct / 100;
  const out: Incidente[] = [];
  let i = 30;
  while (i < p.length) {
    // no comparar a través de un hueco de datos
    const huecoAntes = p[i][0] - p[i - 30][0] > 6 * 60_000;
    let ref = 0;
    for (let k = i - 30; k < i; k++) ref = Math.max(ref, p[k][1]);
    if (!huecoAntes && ref > nivelMinimo && p[i][1] < ref * (1 - u)) {
      let j = i, min = p[i];
      const limite = p[i][0] + 3 * 3600_000;
      while (j < p.length && p[j][1] < ref * (1 - u / 2) && p[j][0] < limite) {
        if (p[j][1] < min[1]) min = p[j];
        j++;
      }
      const recupero = j < p.length && p[j][1] >= ref * (1 - u / 2);
      if (recupero) {
        const fin = p[j];
        const caida = (ref - min[1]) / ref;
        let conHueco = false;
        for (let k = i + 1; k <= j; k++) if (p[k][0] - p[k - 1][0] > 120_000) conHueco = true;
        const d = diaDe(p[i][0]);
        out.push({
          id: `${d}-${horaTexto(p[i][0])}`,
          dia: d,
          inicio: horaTexto(p[i][0]),
          fin: horaTexto(fin[0]),
          inicioTs: p[i][0],
          finTs: fin[0],
          duracionMin: redondear((fin[0] - p[i][0]) / 60000),
          nivelPrevio: ref,
          minimo: min[1],
          horaMinimo: horaTexto(min[0]),
          caidaPct: redondear(caida * 100),
          tiendasPerdidas: ref - min[1],
          severidad: caida >= 0.4 ? 'crítica' : caida >= 0.2 ? 'alta' : 'media',
          ...(conHueco ? { nota: 'Hay un hueco de datos dentro de este incidente.' } : {}),
        });
        i = j + 30;
      } else {
        i = j + 1; // descenso sin recuperación: cierre normal, se ignora
      }
    } else i++;
  }
  return out;
}

/** Análisis de un archivo subido por el usuario al chat (mismas reglas que el dashboard). */
export function analizarArchivo(nombre: string, puntos: Punto[]) {
  const p = [...puntos].filter((x) => Number.isFinite(x[0]) && Number.isFinite(x[1])).sort((a, b) => a[0] - b[0]);
  if (p.length < 2) return { error: 'El archivo no tiene suficientes mediciones.' };
  let pico = p[0], min = p[0], suma = 0;
  for (const x of p) { suma += x[1]; if (x[1] > pico[1]) pico = x; if (x[1] < min[1]) min = x; }
  const inc = detectar(p, 12, pico[1] * 0.05).map(({ inicioTs, finTs, ...r }) => r);
  const conocidos = p.filter((x) => SERIE_TS.has(x[0])).length;
  return {
    archivo: nombre,
    mediciones: p.length,
    desde: `${diaDe(p[0][0])} ${horaTexto(p[0][0])}`,
    hasta: `${diaDe(p.at(-1)![0])} ${horaTexto(p.at(-1)![0])}`,
    pico: pico[1], horaPico: `${diaDe(pico[0])} ${horaTexto(pico[0])}`,
    minimo: min[1], horaMinimo: `${diaDe(min[0])} ${horaTexto(min[0])}`,
    promedio: Math.round(suma / p.length),
    cambioPct: redondear(((p.at(-1)![1] - p[0][1]) / (p[0][1] || 1)) * 100),
    incidentes: inc,
    yaEstabaEnElDashboardPct: redondear((conocidos / p.length) * 100),
  };
}

// ---------- resumen por día ----------
export function resumenDia(dia: string) {
  const p = puntosDe(dia);
  let pico = p[0], minOp = p[0], suma = 0;
  for (const x of p) {
    suma += x[1];
    if (x[1] > pico[1]) pico = x;
  }
  // mínimo dentro de la franja de operación fuerte (11:00–21:00)
  const franja = p.filter((x) => horaDe(x[0]) >= 11 && horaDe(x[0]) < 21);
  minOp = franja.reduce((a, b) => (b[1] < a[1] ? b : a), franja[0] ?? p[0]);
  const esperados = Math.round((p.at(-1)![0] - p[0][0]) / PASO_MS) + 1;
  const inc = incidentes(12, dia);
  return {
    dia,
    diaSemana: diaSemana(dia),
    desde: horaTexto(p[0][0]),
    hasta: horaTexto(p.at(-1)![0]),
    pico: pico[1],
    horaPico: horaTexto(pico[0]),
    promedio: Math.round(suma / p.length),
    minimoFranja11a21: minOp[1],
    horaMinimoFranja: horaTexto(minOp[0]),
    coberturaPct: redondear((p.length / esperados) * 100),
    completo: p.at(-1)![0] - p[0][0] > 17 * 3600_000,
    mediciones: p.length,
    incidentes: inc.length,
    minutosEnIncidente: redondear(inc.reduce((s, x) => s + x.duracionMin, 0)),
    peorCaidaPct: inc.length ? Math.max(...inc.map((x) => x.caidaPct)) : 0,
    nota: 'Los incidentes usan un umbral de 12% en 5 min; peorCaidaPct es la caída real del peor incidente del día.',
  };
}

// ---------- resumen general ----------
export function resumenGeneral() {
  const dias = DIAS.map(resumenDia);
  const inc = incidentes();
  const mejor = dias.reduce((a, b) => (b.pico > a.pico ? b : a));
  const peor = inc.reduce<Incidente | null>((a, b) => (!a || b.caidaPct > a.caidaPct ? b : a), null);
  const completos = dias.filter((d) => d.completo);
  return {
    metrica: 'synthetic_monitoring_visible_stores (tiendas visibles según monitoreo sintético)',
    periodo: `${DIAS[0]} a ${DIAS.at(-1)} (hora de Colombia)`,
    dias: DIAS.length,
    mediciones: SERIE.length,
    intervalo: 'una medición cada 10 segundos',
    picoMaximo: { valor: mejor.pico, dia: mejor.dia, hora: mejor.horaPico },
    promedioPicoDiario: Math.round(completos.reduce((s, d) => s + d.pico, 0) / completos.length),
    totalIncidentes: inc.length,
    peorIncidente: peor,
    huecosDeDatos: huecos().length,
    nota: 'El último día (2026-02-11) está incompleto: termina a las 15:00.',
  };
}

// ---------- perfil por hora ----------
export function perfilHorario(dia?: string) {
  const p = puntosDe(dia);
  const suma = new Array(24).fill(0), n = new Array(24).fill(0);
  for (const x of p) { const h = horaDe(x[0]); suma[h] += x[1]; n[h]++; }
  return suma
    .map((s, h) => ({ hora: h, promedio: n[h] ? Math.round(s / n[h]) : null }))
    .filter((x) => x.promedio !== null) as { hora: number; promedio: number }[];
}

// ---------- valor en un momento ----------
export function valorEn(dia: string, hora: string) {
  const ts = aTs(dia, hora);
  const p = puntosDe(dia);
  let mejor = p[0];
  for (const x of p) if (Math.abs(x[0] - ts) < Math.abs(mejor[0] - ts)) mejor = x;
  const distancia = Math.abs(mejor[0] - ts) / 60000;
  return {
    dia, horaPedida: hora, horaMedicion: horaTexto(mejor[0]), tiendasVisibles: mejor[1],
    aviso: distancia > 2 ? `No hay medición exacta; la más cercana está a ${redondear(distancia)} min.` : undefined,
  };
}

// ---------- estadística de un rango ----------
export function estadisticaRango(dia: string, desde: string, hasta: string) {
  const a = aTs(dia, desde), b = aTs(dia, hasta);
  const p = puntosDe(dia).filter((x) => x[0] >= a && x[0] <= b);
  if (!p.length) return { error: 'No hay mediciones en ese rango.' };
  const vals = p.map((x) => x[1]);
  const max = Math.max(...vals), min = Math.min(...vals);
  return {
    dia, desde, hasta, mediciones: p.length,
    inicio: p[0][1], final: p.at(-1)![1],
    cambioPct: redondear(((p.at(-1)![1] - p[0][1]) / p[0][1]) * 100),
    maximo: max, horaMaximo: horaTexto(p[vals.indexOf(max)][0]),
    minimo: min, horaMinimo: horaTexto(p[vals.indexOf(min)][0]),
    promedio: Math.round(vals.reduce((s, v) => s + v, 0) / vals.length),
  };
}

// ---------- comparar días ----------
export function compararDias(a: string, b: string) {
  const ra = resumenDia(a), rb = resumenDia(b);
  const pa = perfilHorario(a), pb = perfilHorario(b);
  const porHora = pa
    .map((x) => {
      const y = pb.find((z) => z.hora === x.hora);
      return y ? { hora: x.hora, [a]: x.promedio, [b]: y.promedio, diferenciaPct: redondear(((y.promedio - x.promedio) / x.promedio) * 100) } : null;
    })
    .filter(Boolean);
  return { [a]: ra, [b]: rb, diferenciaPicoPct: redondear(((rb.pico - ra.pico) / ra.pico) * 100), porHora };
}

// ---------- series para gráficas (reducidas) ----------
export function serieReducida(minutos: number, dia?: string) {
  const p = puntosDe(dia);
  const paso = minutos * 60_000;
  const cubos = new Map<number, { s: number; n: number; min: number }>();
  for (const [ts, v] of p) {
    const k = Math.floor(ts / paso) * paso;
    const c = cubos.get(k);
    if (c) { c.s += v; c.n++; c.min = Math.min(c.min, v); } else cubos.set(k, { s: v, n: 1, min: v });
  }
  // Si entre dos cubos faltan más de 30 min (la madrugada sin monitoreo), se inserta un corte
  // para que la gráfica no dibuje una línea inventada sobre ese periodo.
  const out: { ts: number; valor: number | null; minimo: number | null }[] = [];
  let previo = 0;
  for (const [ts, c] of cubos) {
    if (previo && ts - previo > 30 * 60_000) out.push({ ts: previo + paso, valor: null, minimo: null });
    out.push({ ts, valor: Math.round(c.s / c.n), minimo: c.min });
    previo = ts;
  }
  return out;
}
