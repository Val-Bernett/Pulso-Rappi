// Lectura de CSV en el navegador (sin dependencias). Acepta dos formatos:
// 1) el exporte ancho del monitoreo (una fila, una columna por fecha), como los 201 archivos originales;
// 2) un CSV largo de dos columnas: fecha/hora, valor.
export type Punto = [number, number];

const aFecha = (s: string) => {
  const limpio = s.trim().replace(/^"|"$/g, '').replace(/\s*\(.*\)\s*$/, '');
  const t = Date.parse(limpio);
  return Number.isFinite(t) ? t : NaN;
};

export function leerCsv(texto: string): Punto[] {
  const lineas = texto.trim().split(/\r?\n/).filter(Boolean);
  if (!lineas.length) return [];
  const cab = lineas[0].split(',');
  // formato ancho: muchas columnas con fechas en la cabecera
  if (cab.length > 5 && Number.isFinite(aFecha(cab[cab.length - 1]))) {
    const out: Punto[] = [];
    for (const fila of lineas.slice(1)) {
      const v = fila.split(',');
      for (let i = 0; i < cab.length; i++) {
        const ts = aFecha(cab[i]);
        const n = Number(v[i]);
        if (Number.isFinite(ts) && v[i] !== '' && Number.isFinite(n)) out.push([ts, n]);
      }
    }
    return out;
  }
  // formato largo: fecha,valor
  const out: Punto[] = [];
  for (const fila of lineas) {
    const [f, v] = fila.split(',');
    const ts = aFecha(f ?? ''), n = Number(v);
    if (Number.isFinite(ts) && Number.isFinite(n)) out.push([ts, n]);
  }
  return out;
}

/** Descarga un CSV generado en el navegador. */
export function descargarCsv(nombre: string, filas: (string | number)[][]) {
  const texto = '\ufeff' + filas.map((f) => f.map((c) => {
    const s = String(c);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
