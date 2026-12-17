// Componente de servidor: calcula todo con lib/analitica y lo envía ya listo al cliente.
import Dashboard from '@/components/Dashboard';
import * as A from '@/lib/analitica';

export default function Inicio() {
  const dias = A.DIAS.map(A.resumenDia);
  const incidentes = A.incidentes();
  const huecos = A.huecos();
  const general = A.resumenGeneral();
  const serieTotal = A.serieReducida(5);
  const seriePorDia = Object.fromEntries(A.DIAS.map((d) => [d, A.serieReducida(1, d)]));
  const perfilGeneral = A.perfilHorario();
  const perfilPorDia = Object.fromEntries(A.DIAS.map((d) => [d, A.perfilHorario(d)]));
  return (
    <Dashboard
      datos={{ dias, incidentes, huecos, general, serieTotal, seriePorDia, perfilGeneral, perfilPorDia }}
    />
  );
}
