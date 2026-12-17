'use client';
import { useEffect, useRef, useState } from 'react';

type Herramienta = { nombre: string; args: Record<string, unknown> };
type Mensaje = { rol: 'usuario' | 'asistente'; texto: string; herramientas?: Herramienta[]; modo?: 'ia' | 'local' };

const SUGERENCIAS = [
  '¿Cuál fue la peor caída y cuánto duró?',
  '¿A qué hora suele haber más tiendas visibles?',
  'Compara el 3 y el 10 de febrero',
  '¿Cuántas tiendas había el 10 feb a las 16:15?',
  '¿Hubo huecos en el monitoreo?',
];

// Formato mínimo para lo que responde el modelo: **negrita** y listas con "-" o "•".
function enLinea(t: string) {
  return t.split(/(\*\*[^*]+\*\*)/g).map((x, k) =>
    x.startsWith('**') && x.endsWith('**') ? <strong key={k}>{x.slice(2, -2)}</strong> : x);
}
function Formato({ texto }: { texto: string }) {
  const bloques: React.ReactNode[] = [];
  let lista: string[] = [];
  const cerrar = () => { if (lista.length) { bloques.push(<ul key={bloques.length}>{lista.map((l, k) => <li key={k}>{enLinea(l)}</li>)}</ul>); lista = []; } };
  for (const linea of texto.split('\n')) {
    const l = linea.trim();
    if (/^([-•*]|\d+\.)\s+/.test(l)) lista.push(l.replace(/^([-•*]|\d+\.)\s+/, ''));
    else { cerrar(); if (l) bloques.push(<p key={bloques.length}>{enLinea(l)}</p>); }
  }
  cerrar();
  return <>{bloques}</>;
}

const NOMBRES: Record<string, string> = {
  resumen_general: 'Resumen general',
  resumen_dia: 'Resumen del día',
  listar_incidentes: 'Detector de incidentes',
  perfil_horario: 'Perfil por hora',
  valor_en: 'Valor en un momento',
  estadistica_rango: 'Estadística de rango',
  comparar_dias: 'Comparar días',
  huecos_de_datos: 'Huecos de datos',
};

export default function Chat({ abierto, onCerrar, diaSeleccionado }: {
  abierto: boolean; onCerrar: () => void; diaSeleccionado: string | null;
}) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [cargando, setCargando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth' }); }, [mensajes, cargando]);

  async function enviar(pregunta: string) {
    const q = pregunta.trim();
    if (!q || cargando) return;
    const nuevos: Mensaje[] = [...mensajes, { rol: 'usuario', texto: q }];
    setMensajes(nuevos);
    setTexto('');
    setCargando(true);
    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mensajes: nuevos.map(({ rol, texto }) => ({ rol, texto })),
          diaSeleccionado: diaSeleccionado ?? undefined,
        }),
      });
      const d = await r.json();
      setMensajes([...nuevos, { rol: 'asistente', texto: d.texto, herramientas: d.herramientas, modo: d.modo }]);
    } catch {
      setMensajes([...nuevos, { rol: 'asistente', texto: 'No me pude conectar. Intenta de nuevo.' }]);
    } finally {
      setCargando(false);
    }
  }

  return (
    <aside className={`chat ${abierto ? 'abierto' : ''}`} aria-label="Asistente de datos" aria-hidden={!abierto}>
      <div className="chat-cab">
        <div className="chat-avatar" aria-hidden>
          <svg viewBox="0 0 64 64"><path d="M8 36h12l6-14 8 24 6-16 4 6h12" /></svg>
        </div>
        <div className="chat-titulo">
          <strong>Pulso IA</strong>
          <span>{diaSeleccionado ? `Viendo el ${diaSeleccionado.slice(8)} feb` : 'Viendo los 11 días'} · responde con datos reales</span>
        </div>
        <button className="chat-cerrar" onClick={onCerrar} aria-label="Cerrar">×</button>
      </div>

      <div className="chat-cuerpo">
        {!mensajes.length && (
          <div className="chat-bienvenida">
            <p>Hola, soy <b>Pulso IA</b>. Pregúntame sobre la disponibilidad de tiendas: caídas, horas pico, comparaciones entre días o el valor en un momento exacto.</p>
            <p className="chat-explica">No adivino cifras: cada respuesta sale de funciones que calculan sobre las 67.141 mediciones. Debajo de cada respuesta verás cuáles usé.</p>
            <div className="sugerencias">
              {SUGERENCIAS.map((s) => <button key={s} onClick={() => enviar(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={`burbuja ${m.rol}`}>
            <div className="burbuja-texto">{m.rol === 'asistente' ? <Formato texto={m.texto} /> : m.texto}</div>
            {!!m.herramientas?.length && (
              <div className="usadas">
                {m.herramientas.map((h, k) => (
                  <span key={k} className="usada" title={JSON.stringify(h.args)}>
                    <svg viewBox="0 0 24 24" aria-hidden><path d="M14 6a4 4 0 0 0-5 5L4 16l4 4 5-5a4 4 0 0 0 5-5l-3 1-2-2z" /></svg>
                    {NOMBRES[h.nombre] ?? h.nombre}
                    {Object.keys(h.args).length > 0 && <em>{Object.values(h.args).join(', ')}</em>}
                  </span>
                ))}
                {m.modo === 'local' && <span className="usada local">modo sin IA</span>}
              </div>
            )}
          </div>
        ))}
        {cargando && <div className="burbuja asistente pensando"><i /><i /><i /> <span>consultando los datos…</span></div>}
        <div ref={fin} />
      </div>

      <form className="chat-entrada" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta…" aria-label="Pregunta" />
        <button type="submit" disabled={!texto.trim() || cargando} aria-label="Enviar">
          <svg viewBox="0 0 24 24" aria-hidden><path d="M4 12l16-8-6 16-2-6z" /></svg>
        </button>
      </form>
    </aside>
  );
}
