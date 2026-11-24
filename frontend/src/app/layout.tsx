import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cuidar | Gestão de fisioterapia',
  description: 'Sistema web de gestão fisioterapêutica para agenda, frequência, pacientes e prontuários.',
};

export const viewport: Viewport = {
  themeColor: '#eef4f8',
  width: 'device-width',
  initialScale: 1,
};

export default function EstruturaRaiz({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
