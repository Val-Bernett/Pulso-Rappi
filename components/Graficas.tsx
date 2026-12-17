'use client';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceArea,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { Incidente } from '@/lib/analitica';
import { etiquetaDia, fechaCorta, fechaHora, hora, miles, millones } from './formato';

// Colores leídos de las variables CSS (definidas en globals.css)
const C = {
  serie: 'var(--serie)',
  serieSuave: 'var(--serie-suave)',
  comparacion: 'var(--comparacion)',
  rejilla: 'var(--rejilla)',
  eje: 'var(--texto-3)',
  critico: 'var(--critico)',
  hueco: 'var(--hueco)',
};
const ejeTick = { fill: 'var(--texto-3)', fontSize: 11, fontFamily: 'var(--f-mono)' };

const aTs = (dia: string, hhmm: string) => {
  let ts = Date.parse(`${dia}T${hhmm}:00-05:00`);
  if (hhmm < '06:00') ts += 24 * 3600_000; // madrugada: pertenece al día operativo anterior
  return ts;
};

function Caja({ titulo, filas }: { titulo: string; filas: [string, string, string?][] }) {
  return (
    <div className="tooltip">
      <div className="tooltip-titulo">{titulo}</div>
      {filas.map(([k, v, color]) => (
        <div key={k} className="tooltip-fila">
          <span>{color && <i style={{ background: color }} />}{k}</span><b>{v}</b>
        </div>
      ))}
    </div>
  );
}

type PuntoSerie = { ts: number; valor: number | null; minimo: number | null };
type Hueco = { dia: string; desde: string; hasta: string; minutos: number };

export function GraficaSerie({ serie, incidentes, huecos, porDia }: {
  serie: PuntoSerie[]; incidentes: Incidente[]; huecos: Hueco[]; porDia: boolean;
}) {
  if (!serie.length) return <div className="vacio grande">No hay datos en esa franja horaria.</div>;
  const x0 = serie[0].ts, x1 = serie.at(-1)!.ts;
  const visible = (a: number, b: number) => b >= x0 && a <= x1;
  // En la vista de un día, marcas cada 2 horas exactas
  const marcas: number[] = [];
  if (porDia) for (let t = Math.ceil(x0 / 7_200_000) * 7_200_000 + 3_600_000; t <= x1; t += 7_200_000) if (t >= x0) marcas.push(t);
  return (
    <div className="grafica grafica-alta" data-grafica="serie">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={serie} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="relleno" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--serie)" stopOpacity={0.45} />
              <stop offset="100%" stopColor="var(--serie)" stopOpacity={0.02} />
            </linearGradient>
            <pattern id="rayado" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--hueco)" strokeWidth="2" />
            </pattern>
          </defs>
          <CartesianGrid stroke={C.rejilla} vertical={false} />
          <XAxis dataKey="ts" type="number" domain={[x0, x1]} scale="time" tick={ejeTick} tickLine={false}
            axisLine={{ stroke: C.rejilla }} tickFormatter={(t) => (porDia ? hora(t) : fechaCorta(t))} minTickGap={40}
            {...(porDia && marcas.length > 2 ? { ticks: marcas } : {})} />
          <YAxis tick={ejeTick} tickLine={false} axisLine={false} tickFormatter={millones} width={56} />
          {huecos.map((h) => {
            const a = aTs(h.dia, h.desde), b = aTs(h.dia, h.hasta);
            return visible(a, b) ? <ReferenceArea key={h.dia + h.desde} x1={a} x2={b} fill="url(#rayado)" strokeOpacity={0} ifOverflow="hidden" /> : null;
          })}
          {incidentes.map((i) => visible(i.inicioTs, i.finTs) ? (
            <ReferenceArea key={i.id} x1={i.inicioTs} x2={Math.max(i.finTs, i.inicioTs + (porDia ? 60_000 : 20 * 60_000))}
              fill="var(--critico)" fillOpacity={0.18} stroke="var(--critico)" strokeOpacity={0.6} ifOverflow="hidden"
              label={porDia ? { value: `−${i.caidaPct}%`, position: 'insideTop', fill: 'var(--texto-1)', fontSize: 11, fontFamily: 'var(--f-mono)' } : undefined} />
          ) : null)}
          <Tooltip
            cursor={{ stroke: 'var(--texto-2)', strokeDasharray: '3 3' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as PuntoSerie;
              if (p.valor === null) return null;
              const inc = incidentes.find((i) => p.ts >= i.inicioTs - 60_000 && p.ts <= i.finTs);
              const filas: [string, string, string?][] = [['Tiendas visibles', miles(p.valor), 'var(--serie)']];
              if (p.minimo !== null && p.minimo < p.valor * 0.98) filas.push(['Mínimo del intervalo', miles(p.minimo)]);
              if (inc) filas.push(['Incidente', `−${inc.caidaPct}% (${inc.inicio}–${inc.fin})`, 'var(--critico)']);
              return <Caja titulo={fechaHora(p.ts)} filas={filas} />;
            }}
          />
          <Area type="monotone" dataKey="valor" stroke={C.serie} strokeWidth={2} fill="url(#relleno)"
            isAnimationActive={false} connectNulls={false} activeDot={{ r: 5, stroke: 'var(--superficie)', strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GraficaPerfil({ general, delDia }: {
  general: { hora: number; promedio: number }[];
  delDia: { hora: number; promedio: number }[] | null;
}) {
  const orden = (h: number) => (h < 6 ? h + 24 : h);
  const datos = [...general].sort((a, b) => orden(a.hora) - orden(b.hora)).map((g) => ({
    hora: g.hora,
    general: g.promedio,
    dia: delDia?.find((d) => d.hora === g.hora)?.promedio ?? null,
  }));
  return (
    <div className="grafica" data-grafica="perfil">
      {delDia && (
        <div className="leyenda">
          <span><i className="ley-barra" /> Día elegido</span>
          <span><i className="ley-linea" /> Promedio 11 días</span>
        </div>
      )}
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={datos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid stroke={C.rejilla} vertical={false} />
          <XAxis dataKey="hora" tick={ejeTick} tickLine={false} axisLine={{ stroke: C.rejilla }} tickFormatter={(h) => `${h}h`} interval={1} />
          <YAxis tick={ejeTick} tickLine={false} axisLine={false} tickFormatter={millones} width={56} />
          <Tooltip cursor={{ fill: 'var(--hover)' }} content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as (typeof datos)[number];
            const filas: [string, string, string?][] = [];
            if (p.dia !== null && delDia) filas.push(['Día elegido', miles(p.dia), 'var(--serie)']);
            filas.push(['Promedio 11 días', miles(p.general), delDia ? 'var(--comparacion)' : 'var(--serie)']);
            if (p.dia !== null && delDia) filas.push(['Diferencia', `${(((p.dia - p.general) / p.general) * 100).toFixed(1)}%`]);
            return <Caja titulo={`${String(p.hora).padStart(2, '0')}:00 – ${String(p.hora).padStart(2, '0')}:59`} filas={filas} />;
          }} />
          <Bar dataKey={delDia ? 'dia' : 'general'} fill={C.serie} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          {delDia && <Line dataKey="general" stroke="var(--comparacion)" strokeWidth={2} dot={false} isAnimationActive={false} type="monotone" />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GraficaPicos({ dias, seleccionado, onElegir }: {
  dias: { dia: string; pico: number; horaPico: string; incidentes: number; completo: boolean }[];
  seleccionado: string | null;
  onElegir: (d: string) => void;
}) {
  const datos = dias.map((d) => ({ ...d, etiqueta: `${etiquetaDia(d.dia).semana} ${etiquetaDia(d.dia).numero}` }));
  return (
    <div className="grafica" data-grafica="picos">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={datos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid stroke={C.rejilla} vertical={false} />
          <XAxis dataKey="etiqueta" tick={ejeTick} tickLine={false} axisLine={{ stroke: C.rejilla }} interval={0} />
          <YAxis tick={ejeTick} tickLine={false} axisLine={false} tickFormatter={millones} width={56} />
          <Tooltip cursor={{ fill: 'var(--hover)' }} content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as (typeof datos)[number];
            return <Caja titulo={`${p.etiqueta} feb`} filas={[
              ['Pico', `${miles(p.pico)} · ${p.horaPico}`, 'var(--serie)'],
              ['Incidentes', String(p.incidentes)],
              ...(!p.completo ? [['Ojo', 'día incompleto'] as [string, string]] : []),
            ]} />;
          }} />
          <Bar dataKey="pico" radius={[4, 4, 0, 0]} isAnimationActive={false} onClick={(d: any) => onElegir(d.dia)} cursor="pointer">
            {datos.map((d) => (
              <Cell key={d.dia}
                fill={!seleccionado || seleccionado === d.dia ? C.serie : C.serieSuave}
                fillOpacity={d.completo ? 1 : 0.45} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
