import type { Metadata } from 'next';
import { Bricolage_Grotesque, IBM_Plex_Sans, IBM_Plex_Mono, Instrument_Serif } from 'next/font/google';
import './globals.css';
import './chat.css';
import './ciudad.css';

const titulo = Bricolage_Grotesque({ subsets: ['latin'], variable: '--f-titulo', weight: ['500', '700', '800'] });
const texto = IBM_Plex_Sans({ subsets: ['latin'], variable: '--f-texto', weight: ['400', '500', '600'] });
const serif = Instrument_Serif({ subsets: ['latin'], variable: '--f-serif', weight: '400' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], variable: '--f-mono', weight: ['400', '500'] });

export const metadata: Metadata = {
  title: 'Pulso · Disponibilidad de tiendas',
  description: 'Dashboard y chatbot con IA sobre la disponibilidad histórica de tiendas.',
  icons: { icon: '/icono.svg' },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${titulo.variable} ${texto.variable} ${mono.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
