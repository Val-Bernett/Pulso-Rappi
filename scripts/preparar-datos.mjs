// Une los 201 CSV exportados (formato ancho: una fila, una columna por timestamp),
// elimina duplicados y solapes, y genera una serie limpia en data/serie.json.
import fs from 'node:fs';
import path from 'node:path';

const carpeta = process.argv[2] ?? 'Archivo';
const salida = process.argv[3] ?? 'data/serie.json';

// "Sun Feb 01 2026 06:11:20 GMT-0500 (hora estándar de Colombia)" -> epoch ms
const aFecha = (s) => Date.parse(s.replace(/\s*\(.*\)\s*$/, ''));

const puntos = new Map(); // ts -> valor
let archivos = 0;
for (const f of fs.readdirSync(carpeta).filter((f) => f.endsWith('.csv'))) {
  const [cab, fila] = fs.readFileSync(path.join(carpeta, f), 'utf8').trim().split(/\r?\n/);
  const columnas = cab.split(',');
  const valores = fila.split(',');
  archivos++;
  for (let i = 4; i < columnas.length; i++) {
    const ts = aFecha(columnas[i]);
    const v = Number(valores[i]);
    if (Number.isFinite(ts) && valores[i] !== '' && Number.isFinite(v)) puntos.set(ts, v);
  }
}
const serie = [...puntos.entries()].sort((a, b) => a[0] - b[0]);
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, JSON.stringify({
  metrica: 'synthetic_monitoring_visible_stores',
  zonaHoraria: 'America/Bogota',
  intervaloSegundos: 10,
  archivos,
  puntos: serie,
}));
console.log(`${archivos} archivos -> ${serie.length} puntos únicos`);
console.log('desde', new Date(serie[0][0]).toISOString(), 'hasta', new Date(serie.at(-1)[0]).toISOString());
