import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Buenas y Santas POS',
  description: 'Punto de venta de Buenas y Santas',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO">
      <body>{children}</body>
    </html>
  );
}
