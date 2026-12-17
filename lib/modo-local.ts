// Respaldo sin IA: si no hay clave de Groq o la API falla, un enrutador por palabras
// clave llama a las MISMAS herramientas y arma una respuesta con plantillas.
import { ejecutar } from './herramientas';
import { DIAS } from './analitica';
import type { Incidente } from './analitica';

const fmt = (n: number) => n.toLocaleString('es-CO');
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function buscarDia(t: string, porDefecto?: string) {
  const iso = t.match(/2026-02-(\d{2})/);
  if (iso) return `2026-02-${iso[1]}`;
  const num = t.match(/\b(\d{1,2})\s*(de\s*)?feb/);
  if (num) return `2026-02-${num[1].padStart(2, '0')}`;
  return porDefecto;
}

export function respuestaLocal(pregunta: string, diaSeleccionado?: string) {
  const t = sinTildes(pregunta);
  const dia = buscarDia(t, diaSeleccionado);
  const usar = (nombre: string, args: Record<string, unknown> = {}) => ({ r: ejecutar(nombre, args) as any, h: { nombre, args } });

  if (/(caid|incident|falla|problema|cay)/.test(t)) {
    const { r, h } = usar('listar_incidentes', dia ? { dia } : {});
    const lista = r as Omit<Incidente, 'inicioTs' | 'finTs'>[];
    const texto = lista.length
      ? `Encontré ${lista.length} incidente(s)${dia ? ` el ${dia}` : ''}:\n` +
        lista.map((i) => `• ${i.dia} ${i.inicio}–${i.fin}: cayó ${i.caidaPct}% (de ${fmt(i.nivelPrevio)} a ${fmt(i.minimo)}), ${i.duracionMin} min.`).join('\n')
      : `No hay incidentes${dia ? ` el ${dia}` : ''} con el umbral de 12%.`;
    return { texto, herramientas: [h] };
  }
  if (/(hueco|sin datos|falt)/.test(t)) {
    const { r, h } = usar('huecos_de_datos');
    return { texto: `Hay ${r.length} huecos de datos en horario de operación. El mayor: ${r.sort((a: any, b: any) => b.minutos - a.minutos)[0].dia} de ${r[0].desde} a ${r[0].hasta} (${r[0].minutos} min).`, herramientas: [h] };
  }
  // "¿a qué hora…?" sin un día en la pregunta: perfil de todos los días
  if (/hora/.test(t) && !buscarDia(t)) {
    const { r, h } = usar('perfil_horario', {});
    const top = [...r.porHora].sort((a: any, b: any) => b.promedio - a.promedio).slice(0, 3);
    return {
      texto: `En promedio de los 11 días, la hora con más tiendas visibles es las **${r.horaConMasTiendas}** (${fmt(r.promedioEnEsaHora)}).\n` +
        top.map((x: any) => `- ${x.hora}:00 → ${fmt(x.promedio)}`).join('\n'),
      herramientas: [h],
    };
  }
  if (/(hora|pico|maxim)/.test(t) && dia) {
    const { r, h } = usar('resumen_dia', { dia });
    return { texto: `El ${r.diaSemana} ${dia} el pico fue de ${fmt(r.pico)} tiendas visibles a las ${r.horaPico}. Promedio del día: ${fmt(r.promedio)}.`, herramientas: [h] };
  }
  if (dia && DIAS.includes(dia)) {
    const { r, h } = usar('resumen_dia', { dia });
    return { texto: `${dia} (${r.diaSemana}): pico ${fmt(r.pico)} a las ${r.horaPico}, promedio ${fmt(r.promedio)}, ${r.incidentes} incidente(s) y ${r.coberturaPct}% de cobertura de datos.`, herramientas: [h] };
  }
  const { r, h } = usar('resumen_general');
  return {
    texto: `Del ${r.periodo}: ${fmt(r.mediciones)} mediciones. Pico máximo ${fmt(r.picoMaximo.valor)} tiendas visibles (${r.picoMaximo.dia} ${r.picoMaximo.hora}). ${r.totalIncidentes} incidentes; el peor, ${r.peorIncidente.dia} ${r.peorIncidente.inicio}–${r.peorIncidente.fin} con caída del ${r.peorIncidente.caidaPct}%.`,
    herramientas: [h],
  };
}
