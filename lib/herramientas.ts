// Herramientas que el modelo puede llamar (tool calling).
// Cada una es una función real de lib/analitica.ts: los números nunca los inventa el modelo.
import type OpenAI from 'openai';
import * as A from './analitica';

const dia = { type: 'string', description: 'Día en formato AAAA-MM-DD, por ejemplo 2026-02-10' } as const;
// día opcional: el modelo a veces lo omite, lo manda vacío o null; todo eso significa "todos los días"
const diaOpcional = { type: ['string', 'null'], description: 'Opcional. Día AAAA-MM-DD; omítelo para todos los días.' } as const;
const hora = { type: 'string', description: 'Hora HH:MM en hora de Colombia, por ejemplo 15:30' } as const;

export const HERRAMIENTAS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'resumen_general',
      description: 'Resumen de todo el periodo: días, mediciones, pico máximo, número de incidentes, el peor incidente y huecos de datos.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'resumen_dia',
      description: 'Resumen de un día: pico y hora del pico, promedio, mínimo en la franja 11:00-21:00, cobertura de datos e incidentes.',
      parameters: { type: 'object', properties: { dia }, required: ['dia'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'listar_incidentes',
      description: 'Lista las caídas bruscas de tiendas visibles (bajan más del umbral y luego se recuperan). Opcionalmente de un solo día.',
      parameters: {
        type: 'object',
        properties: {
          umbral_pct: { type: ['number', 'null'], description: 'Opcional. Porcentaje mínimo de caída en 5 minutos. Por defecto 12.' },
          dia: diaOpcional,
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'perfil_horario',
      description: 'Promedio de tiendas visibles por cada hora del día (0-23). Sin día = promedio de todos los días.',
      parameters: { type: 'object', properties: { dia: diaOpcional } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'valor_en',
      description: 'Cuántas tiendas estaban visibles en un día y hora concretos.',
      parameters: { type: 'object', properties: { dia, hora }, required: ['dia', 'hora'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'estadistica_rango',
      description: 'Máximo, mínimo, promedio y cambio porcentual de tiendas visibles entre dos horas de un mismo día.',
      parameters: {
        type: 'object',
        properties: { dia, desde: hora, hasta: hora },
        required: ['dia', 'desde', 'hasta'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'comparar_dias',
      description: 'Compara dos días: resúmenes, diferencia de pico y diferencia por hora.',
      parameters: {
        type: 'object',
        properties: { dia_a: dia, dia_b: dia },
        required: ['dia_a', 'dia_b'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'huecos_de_datos',
      description: 'Periodos dentro del horario de operación en los que no hubo mediciones (posible falla del monitoreo).',
      parameters: { type: 'object', properties: {} },
    },
  },
];

type Args = Record<string, any>;

// "", null, "todos" o ausente = sin filtro de día
const diaOVacio = (d: unknown) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()) ? d.trim() : undefined);

export function ejecutar(nombre: string, args: Args): unknown {
  args = args ?? {};
  try {
    switch (nombre) {
      case 'resumen_general': return A.resumenGeneral();
      case 'resumen_dia': return A.resumenDia(args.dia);
      case 'listar_incidentes':
        return A.incidentes(Number(args.umbral_pct) || 12, diaOVacio(args.dia)).map(({ inicioTs, finTs, ...r }) => r);
      case 'perfil_horario': {
        const perfil = A.perfilHorario(diaOVacio(args.dia));
        const pico = perfil.reduce((a, b) => (b.promedio > a.promedio ? b : a));
        return { dia: diaOVacio(args.dia) ?? 'todos los días', horaConMasTiendas: `${pico.hora}:00`, promedioEnEsaHora: pico.promedio, porHora: perfil };
      }
      case 'valor_en': return A.valorEn(args.dia, args.hora);
      case 'estadistica_rango': return A.estadisticaRango(args.dia, args.desde, args.hasta);
      case 'comparar_dias': return A.compararDias(args.dia_a, args.dia_b);
      case 'huecos_de_datos': return A.huecos();
      default: return { error: `Herramienta desconocida: ${nombre}` };
    }
  } catch (e) {
    return { error: (e as Error).message };
  }
}
