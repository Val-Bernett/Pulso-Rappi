# Pulso · Disponibilidad de tiendas con IA

Dashboard y chatbot semántico sobre el histórico de disponibilidad de tiendas (prueba técnica Rappi AI Interns 2026).

**Demo:** https://pulso-rappi.vercel.app

**Ciudad en vivo:** una maqueta ilustrada donde cada ventana encendida representa ~13 mil tiendas visibles; el cielo cambia con la hora y se puede reproducir el día completo para ver las caídas en tiempo real.

## Qué hace

- **Exportar:** reporte PDF con gráficas, Excel con gráficas y hojas de datos, y CSV.
- **Chat con voz y archivos:** dictado por micrófono (Chrome/Edge) y análisis de un CSV adjunto con las mismas reglas.
- **Dashboard:** pico, promedio, incidentes y cobertura del monitoreo; serie de tiempo con incidentes y huecos marcados; perfil por hora; pico por día; tabla de incidentes y resumen por día. Filtros por día y franja horaria (también por URL: `?dia=2026-02-10`).
- **Chatbot "Pulso IA":** responde preguntas en lenguaje natural usando *tool calling*. El modelo no calcula: decide qué función llamar y las cifras salen del código. Cada respuesta muestra qué herramientas usó.

## Lo que encontré en los datos

Los 201 CSV no son eventos por tienda: son exportes de **una sola métrica agregada** (`synthetic_monitoring_visible_stores`), una medición cada 10 s, del 1 al 11 de febrero de 2026, de ~06:10 a ~00:06.

| Hallazgo | Detalle |
|---|---|
| Duplicados y solapes | Varios archivos repetidos y 20 s de solape entre exportes → se unen por timestamp: **67.141 mediciones únicas** |
| Día operativo | Los registros 00:00–00:06 pertenecen al día anterior |
| Cierre nocturno | Cada noche las tiendas visibles bajan de forma natural: **no** es un incidente |
| Incidentes reales | Caída > 12% en 5 min **que luego se recupera**: 4 en 11 días |
| Peor incidente | **Mar 10 feb, 15:24–16:42**: de 5,77 M a 1,6 M tiendas visibles (−72,2%, 78 min) |
| Huecos de monitoreo | 7; el mayor, 8 feb 19:00–19:59 (justo durante otra caída del −46,7%) |

## Decisiones y por qué

| Decisión | Por qué |
|---|---|
| **Tool calling** en vez de pasarle el CSV al modelo | Con 67.141 filas el modelo se satura e inventa cifras. Con 8 funciones, el LLM solo decide qué llamar y los números salen del código. |
| **Incidente = caída de más del 12% en 5 minutos que luego se recupera** | Sin la condición de recuperación, el detector marcaba 24 "caídas" que en realidad eran el cierre normal de cada noche. Con ella quedan 4 incidentes reales. |
| **Plan B sin IA** | Si la API falla o no hay clave, un enrutador por palabras clave usa las mismas funciones: el chat nunca se cae y avisa el motivo. |
| **Groq con `gpt-oss-120b`** | Responde en menos de un segundo, tiene plan gratuito y elige bien las funciones. |
| **Un solo motor de cálculo** (`lib/analitica.ts`) | El dashboard y el chatbot leen lo mismo, así que una gráfica y una respuesta nunca se contradicen. |
| **Ser honesto con los límites de los datos** | No hay ID de tienda; si alguien pregunta por una tienda, el chat lo explica en vez de inventar. |

## Arquitectura

```
Archivo/*.csv ──► scripts/preparar-datos.mjs ──► data/serie.json
                                                     │
                                         lib/analitica.ts  (todas las cifras)
                                          │                    │
                          app/page.tsx (servidor)     lib/herramientas.ts (8 tools)
                                          │                    │
                          components/Dashboard        app/api/chat/route.ts ──► Groq (gpt-oss-120b)
```

- **Next.js 15 + TypeScript**, desplegado en **Vercel**.
- **Recharts** para las gráficas.
- **Groq** con el SDK de OpenAI (API compatible), modelo `openai/gpt-oss-120b`: rápido, gratuito y con buen *tool calling*.
- **Modo sin IA:** si no hay clave o la API falla, un enrutador por palabras clave usa las mismas herramientas, así el chat nunca queda caído.

### Herramientas del chatbot

| Herramienta | Para qué |
|---|---|
| `resumen_general` | Visión de todo el periodo |
| `resumen_dia` | Pico, promedio, cobertura e incidentes de un día |
| `listar_incidentes` | Caídas bruscas (umbral configurable) |
| `perfil_horario` | Promedio por hora (de un día o de todos) |
| `valor_en` | Tiendas visibles en un día y hora |
| `estadistica_rango` | Máx/mín/promedio entre dos horas |
| `comparar_dias` | Dos días lado a lado, hora por hora |
| `huecos_de_datos` | Periodos sin mediciones |

## Correr localmente

```bash
npm install
cp .env.example .env.local   # pega tu GROQ_API_KEY (gratis en console.groq.com)
npm run datos                 # solo si cambian los CSV
npm run dev
```

## Herramientas de IA usadas

- **Claude Code**: análisis exploratorio de los CSV, detección del formato real de los datos y generación del código.
- **Groq + gpt-oss-120b**: el cerebro del chatbot, con *tool calling* para no alucinar cifras.

Hecho por Valery Teheran Bernett.
