// Formatos compartidos (siempre en hora de Colombia, sin importar dónde se abra la página).
const TZ = 'America/Bogota';

export const miles = (n: number) => n.toLocaleString('es-CO');
export const millones = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 2 })} M`
  : n >= 1000 ? `${Math.round(n / 1000).toLocaleString('es-CO')} k` : String(n);

export const hora = (ts: number) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(ts);

export const fechaCorta = (ts: number) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: 'numeric', month: 'short' }).format(ts);

export const fechaHora = (ts: number) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(ts);

const SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const etiquetaDia = (dia: string) => {
  const d = new Date(dia + 'T12:00:00Z');
  return { semana: SEMANA[d.getUTCDay()], numero: d.getUTCDate() };
};
