// Exportación a PDF y Excel CON las gráficas, generada en el navegador.
// Las gráficas de Recharts son SVG: se copian con sus colores ya resueltos y se convierten a PNG.
import type { Incidente } from './analitica';

type Fila = (string | number)[];
export type DatosReporte = {
  titulo: string;               // "1 al 11 de febrero de 2026" o "Martes 10 de febrero"
  sufijo: string;               // para el nombre del archivo
  kpis: { etiqueta: string; valor: string; detalle: string }[];
  dias: { dia: string; diaSemana: string; desde: string; hasta: string; pico: number; horaPico: string; promedio: number; coberturaPct: number; incidentes: number; minutosEnIncidente: number }[];
  incidentes: Incidente[];
  huecos: { dia: string; desde: string; hasta: string; minutos: number }[];
  serie: { ts: number; valor: number | null; minimo: number | null }[];
};

const GRAFICAS = [
  { id: 'serie', titulo: 'Tiendas visibles en el tiempo' },
  { id: 'perfil', titulo: 'Tiendas visibles por hora' },
  { id: 'picos', titulo: 'Pico diario' },
] as const;

const PROPIEDADES = ['fill', 'stroke', 'stop-color', 'stop-opacity', 'opacity', 'fill-opacity', 'stroke-opacity',
  'stroke-width', 'stroke-dasharray', 'font-size', 'font-weight'];

/** Convierte una gráfica del dashboard en PNG (fondo oscuro, el doble de resolución). */
async function capturar(id: string): Promise<{ png: string; w: number; h: number } | null> {
  const svg = document.querySelector(`[data-grafica="${id}"] svg.recharts-surface`) as SVGSVGElement | null;
  if (!svg) return null;
  const { width: w, height: h } = svg.getBoundingClientRect();
  const copia = svg.cloneNode(true) as SVGSVGElement;
  const originales = [svg, ...Array.from(svg.querySelectorAll('*'))];
  const copias = [copia, ...Array.from(copia.querySelectorAll('*'))];
  originales.forEach((el, i) => {
    const cs = getComputedStyle(el);
    for (const p of PROPIEDADES) {
      const v = cs.getPropertyValue(p);
      if (v) (copias[i] as SVGElement).style.setProperty(p, v);
    }
    (copias[i] as SVGElement).style.setProperty('font-family', 'Helvetica, Arial, sans-serif');
  });
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copia.setAttribute('width', String(w));
  copia.setAttribute('height', String(h));
  const fondo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  fondo.setAttribute('width', '100%'); fondo.setAttribute('height', '100%'); fondo.setAttribute('fill', '#121a33');
  copia.insertBefore(fondo, copia.firstChild);

  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copia));
  await img.decode();
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(w * 2); lienzo.height = Math.round(h * 2);
  const ctx = lienzo.getContext('2d')!;
  ctx.scale(2, 2);
  ctx.drawImage(img, 0, 0, w, h);
  return { png: lienzo.toDataURL('image/png'), w, h };
}

async function capturarTodas() {
  const out: { titulo: string; png: string; w: number; h: number }[] = [];
  for (const g of GRAFICAS) {
    const c = await capturar(g.id);
    if (c) out.push({ titulo: g.titulo, ...c });
  }
  return out;
}

const horaColombia = (ts: number) => new Date(ts - 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
const texto = (s: string) => s.replace(/−/g, '-').replace(/·/g, '-').replace(/≈/g, '~');

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function tablas(d: DatosReporte) {
  return {
    dias: [['Día', 'Día semana', 'Desde', 'Hasta', 'Pico', 'Hora pico', 'Promedio', 'Cobertura %', 'Incidentes', 'Min. en incidente'],
      ...d.dias.map((x) => [x.dia, x.diaSemana, x.desde, x.hasta, x.pico, x.horaPico, x.promedio, x.coberturaPct, x.incidentes, x.minutosEnIncidente])] as Fila[],
    incidentes: [['Día', 'Inicio', 'Fin', 'Duración (min)', 'Nivel previo', 'Mínimo', 'Hora mínimo', 'Caída %', 'Severidad'],
      ...d.incidentes.map((i) => [i.dia, i.inicio, i.fin, i.duracionMin, i.nivelPrevio, i.minimo, i.horaMinimo, i.caidaPct, i.severidad])] as Fila[],
    huecos: [['Día', 'Desde', 'Hasta', 'Minutos'], ...d.huecos.map((h) => [h.dia, h.desde, h.hasta, h.minutos])] as Fila[],
    serie: [['Fecha y hora (Colombia)', 'Tiendas visibles (promedio)', 'Mínimo del intervalo'],
      ...d.serie.filter((p) => p.valor !== null).map((p) => [horaColombia(p.ts), p.valor!, p.minimo!])] as Fila[],
  };
}

// ======================= PDF =======================
export async function exportarPdf(d: DatosReporte) {
  const [{ jsPDF }, { default: autoTable }, graficas] = await Promise.all([import('jspdf'), import('jspdf-autotable'), capturarTodas()]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = 297, H = 210, M = 12;
  const fondo = () => { doc.setFillColor(11, 16, 32); doc.rect(0, 0, W, H, 'F'); };
  const encabezado = (sub: string) => {
    fondo();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(255, 122, 74);
    doc.text('Pulso', M, 16);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(185, 194, 222);
    doc.text(texto(`Reporte de disponibilidad de tiendas - ${d.titulo} - ${sub}`), M + 22, 16);
    doc.setDrawColor(42, 53, 96); doc.line(M, 20, W - M, 20);
  };
  const t = tablas(d);

  // Página 1: cifras clave y serie de tiempo
  encabezado('Resumen');
  const anchoKpi = (W - 2 * M - 3 * 6) / 4;
  d.kpis.forEach((k, i) => {
    const x = M + i * (anchoKpi + 6);
    doc.setFillColor(24, 33, 65); doc.roundedRect(x, 26, anchoKpi, 28, 3, 3, 'F');
    doc.setFontSize(9); doc.setTextColor(139, 149, 184); doc.text(texto(k.etiqueta.toUpperCase()), x + 5, 33);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.setTextColor(244, 241, 236); doc.text(texto(k.valor), x + 5, 44);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(139, 149, 184); doc.text(texto(k.detalle), x + 5, 50);
  });
  const dibujar = (g: (typeof graficas)[number] | undefined, x: number, y: number, ancho: number, altoMax: number) => {
    if (!g) return;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(244, 241, 236); doc.text(texto(g.titulo), x, y);
    const alto = Math.min(altoMax, (g.h / g.w) * ancho);
    doc.addImage(g.png, 'PNG', x, y + 4, (g.w / g.h) * alto, alto);
  };
  dibujar(graficas.find((g) => g.titulo.startsWith('Tiendas visibles en')), M, 64, W - 2 * M, 125);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(139, 149, 184);
  doc.text('Incidente = caída de más de 12% en 5 minutos que luego se recupera. La baja de cada noche (22:00-00:00) es el cierre normal.', M, H - 8);

  // Página 2: patrones
  doc.addPage(); encabezado('Patrones');
  const mitad = (W - 2 * M - 8) / 2;
  dibujar(graficas.find((g) => g.titulo.endsWith('por hora')), M, 30, mitad, 150);
  dibujar(graficas.find((g) => g.titulo === 'Pico diario'), M + mitad + 8, 30, mitad, 150);

  // Página 3: tablas
  doc.addPage(); encabezado('Detalle');
  const estilo = {
    theme: 'grid' as const,
    styles: { fillColor: [19, 27, 54] as [number, number, number], textColor: [214, 220, 240] as [number, number, number], lineColor: [42, 53, 96] as [number, number, number], fontSize: 8.5, cellPadding: 1.8 },
    headStyles: { fillColor: [255, 106, 61] as [number, number, number], textColor: [26, 15, 10] as [number, number, number], fontStyle: 'bold' as const },
    margin: { left: M, right: M },
    willDrawPage: () => fondo(),
  };
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(244, 241, 236);
  doc.text('Incidentes detectados', M, 30);
  autoTable(doc, { ...estilo, startY: 33, head: [t.incidentes[0] as string[]], body: t.incidentes.slice(1).map((f) => f.map((c) => texto(String(c)))) });
  const y = ((doc as any).lastAutoTable?.finalY ?? 60) + 10;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(244, 241, 236);
  doc.text('Resumen por día', M, y);
  autoTable(doc, { ...estilo, startY: y + 3, head: [t.dias[0] as string[]], body: t.dias.slice(1).map((f) => f.map((c) => texto(String(c)))) });

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(139, 149, 184);
    doc.text(`Pulso - pulso-rappi.vercel.app - página ${i} de ${paginas}`, W - M, H - 8, { align: 'right' });
  }
  doc.save(`pulso-reporte-${d.sufijo}.pdf`);
}

// ======================= EXCEL =======================
export async function exportarExcel(d: DatosReporte) {
  const [{ default: ExcelJS }, graficas] = await Promise.all([import('exceljs'), capturarTodas()]);
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Pulso';
  const t = tablas(d);

  // Hoja 1: resumen + gráficas como imágenes
  const hg = libro.addWorksheet('Resumen y gráficas', { views: [{ showGridLines: false }] });
  hg.getColumn(1).width = 26; hg.getColumn(2).width = 22; hg.getColumn(3).width = 30;
  hg.getCell('A1').value = 'Pulso · Disponibilidad de tiendas';
  hg.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FFFF6A3D' } };
  hg.getCell('A2').value = d.titulo;
  hg.getCell('A2').font = { italic: true, color: { argb: 'FF6B7280' } };
  d.kpis.forEach((k, i) => {
    const r = hg.getRow(4 + i);
    r.getCell(1).value = k.etiqueta; r.getCell(1).font = { bold: true };
    r.getCell(2).value = k.valor; r.getCell(3).value = k.detalle;
  });
  let fila = 10;
  for (const g of graficas) {
    hg.getCell(`A${fila}`).value = g.titulo;
    hg.getCell(`A${fila}`).font = { bold: true, size: 13 };
    const id = libro.addImage({ base64: g.png, extension: 'png' });
    const ancho = 900, alto = Math.round((g.h / g.w) * ancho);
    hg.addImage(id, { tl: { col: 0, row: fila }, ext: { width: ancho, height: alto } });
    fila += Math.ceil(alto / 20) + 3; // ~20 px por fila
  }

  // Hojas de datos
  const hojaDatos = (nombre: string, filas: Fila[], anchos: number[], numeros: number[] = []) => {
    const h = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
    filas.forEach((f) => h.addRow(f));
    anchos.forEach((w, i) => (h.getColumn(i + 1).width = w));
    const cab = h.getRow(1);
    cab.font = { bold: true, color: { argb: 'FF1A0F0A' } };
    cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF8A5C' } };
    numeros.forEach((c) => (h.getColumn(c).numFmt = '#,##0'));
    h.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: filas[0].length } };
  };
  hojaDatos('Por día', t.dias, [12, 12, 8, 8, 13, 10, 13, 12, 11, 17], [5, 7]);
  hojaDatos('Incidentes', t.incidentes, [12, 8, 8, 14, 13, 12, 12, 10, 10], [5, 6]);
  hojaDatos('Huecos', t.huecos, [12, 8, 8, 10]);
  hojaDatos('Serie', t.serie, [24, 26, 20], [2, 3]);

  const buffer = await libro.xlsx.writeBuffer();
  descargar(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `pulso-reporte-${d.sufijo}.xlsx`);
}
