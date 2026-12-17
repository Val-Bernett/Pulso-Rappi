// Chatbot semántico con tool calling sobre Groq (API compatible con OpenAI).
import OpenAI from 'openai';
import { HERRAMIENTAS, ejecutar } from '@/lib/herramientas';
import { DIAS, diaSemana, analizarArchivo } from '@/lib/analitica';
import type OpenAIType from 'openai';
import { respuestaLocal } from '@/lib/modo-local';

export const runtime = 'nodejs';

type Mensaje = { rol: 'usuario' | 'asistente'; texto: string };

const SISTEMA = `Eres "Pulso", el analista de disponibilidad de tiendas de Rappi dentro de un dashboard.
Datos: métrica synthetic_monitoring_visible_stores = cantidad de tiendas visibles para los usuarios según el monitoreo sintético, una medición cada 10 s.
Días disponibles (hora de Colombia): ${DIAS.map((d) => `${d} (${diaSemana(d)})`).join(', ')}. El día operativo va de ~06:10 a ~00:06; el 2026-02-11 está incompleto (hasta 15:00).
Reglas:
- NUNCA inventes ni calcules cifras de memoria: usa siempre las herramientas y cita sus números.
- Una "caída" o "incidente" es una baja brusca que luego se recupera. La baja de cada noche (22:00-00:00) es el cierre normal de tiendas, no un incidente.
- Si preguntan algo que los datos no tienen (por ejemplo, el nombre o ID de una tienda, ciudades o motivos), dilo con claridad: los datos son un total agregado, sin detalle por tienda.
- Responde en español, breve y claro (máx. 6 líneas o una lista corta con guiones). No uses tablas ni encabezados. Escribe los números grandes con separador de miles (5.766.129) o en millones (5,77 M).
- Si el usuario dice "hoy", "este día" o similar, usa el día que está viendo en el dashboard.`;

const HERRAMIENTA_ARCHIVO: OpenAIType.Chat.Completions.ChatCompletionTool = {
  type: 'function',
  function: {
    name: 'archivo_adjunto',
    description: 'Analiza el CSV que el usuario adjuntó al chat con las mismas reglas del dashboard: rango, pico, mínimo, promedio, incidentes y cuánto coincide con los datos ya cargados.',
    parameters: { type: 'object', properties: {} },
  },
};

export async function POST(req: Request) {
  const { mensajes, diaSeleccionado, archivo } = (await req.json()) as {
    mensajes: Mensaje[]; diaSeleccionado?: string; archivo?: { nombre: string; puntos: [number, number][] };
  };
  const ultima = mensajes.at(-1)?.texto ?? '';
  const puntosArchivo = archivo?.puntos?.slice(0, 50_000) ?? [];

  // Sin IA: si hay archivo, igual se analiza con las mismas reglas
  const local = () => {
    if (archivo && puntosArchivo.length) {
      const r: any = analizarArchivo(archivo.nombre, puntosArchivo);
      if (r.error) return { texto: r.error, herramientas: [] };
      return {
        texto: `Analicé **${r.archivo}**: ${r.mediciones} mediciones, de ${r.desde} a ${r.hasta}.\n- Pico: ${r.pico.toLocaleString('es-CO')} (${r.horaPico})\n- Mínimo: ${r.minimo.toLocaleString('es-CO')} (${r.horaMinimo})\n- Incidentes: ${r.incidentes.length}`,
        herramientas: [{ nombre: 'archivo_adjunto', args: { archivo: r.archivo } }],
      };
    }
    return respuestaLocal(ultima, diaSeleccionado);
  };

  if (!process.env.GROQ_API_KEY) {
    return Response.json({ ...local(), modo: 'local', motivo: 'Falta la variable GROQ_API_KEY en el servidor.' });
  }

  const cliente = new OpenAI({ apiKey: process.env.GROQ_API_KEY, baseURL: 'https://api.groq.com/openai/v1' });
  const modelo = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

  const historial: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    {
      role: 'system',
      content: SISTEMA + (diaSeleccionado ? `\nEl usuario está viendo el día ${diaSeleccionado}.` : '\nEl usuario está viendo todos los días.')
        + (archivo ? `\nEl usuario adjuntó el archivo "${archivo.nombre}" con ${puntosArchivo.length} mediciones. Para responder sobre ese archivo usa la herramienta archivo_adjunto.` : ''),
    },
    ...mensajes.slice(-10).map((m) => ({
      role: m.rol === 'usuario' ? ('user' as const) : ('assistant' as const),
      content: m.texto,
    })),
  ];

  const usadas: { nombre: string; args: Record<string, unknown> }[] = [];
  try {
    // Bucle del agente: el modelo pide herramientas, las ejecutamos y le devolvemos el resultado.
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const pedir = (temperatura: number) => cliente.chat.completions.create({
        model: modelo,
        messages: historial,
        tools: archivo ? [...HERRAMIENTAS, HERRAMIENTA_ARCHIVO] : HERRAMIENTAS,
        tool_choice: 'auto',
        temperature: temperatura,
      });
      let r;
      try { r = await pedir(0.2); }
      catch (e) {
        // Groq rechaza (400) cuando el modelo arma mal una llamada: se reintenta una vez antes de caer al modo sin IA
        if ((e as { status?: number }).status === 400) r = await pedir(0);
        else throw e;
      }
      const msg = r.choices[0].message;
      if (!msg.tool_calls?.length) {
        return Response.json({ texto: msg.content ?? '', herramientas: usadas, modo: 'ia' });
      }
      historial.push(msg);
      for (const llamada of msg.tool_calls) {
        if (llamada.type !== 'function') continue;
        const args = JSON.parse(llamada.function.arguments || '{}');
        usadas.push({ nombre: llamada.function.name, args });
        const resultado = llamada.function.name === 'archivo_adjunto'
          ? analizarArchivo(archivo?.nombre ?? 'archivo', puntosArchivo)
          : ejecutar(llamada.function.name, args);
        historial.push({ role: 'tool', tool_call_id: llamada.id, content: JSON.stringify(resultado) });
      }
    }
    return Response.json({ texto: 'No pude terminar el análisis. ¿Puedes reformular la pregunta?', herramientas: usadas, modo: 'ia' });
  } catch (e) {
    // Si la API falla (límite de uso, red), no dejamos al usuario sin respuesta.
    console.error(e);
    return Response.json({ ...local(), modo: 'local', motivo: `La API de IA falló: ${(e as Error).message.slice(0, 120)}` });
  }
}
