import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { InputModalityGuard } from '@/components/input-modality-guard';
import './globals.css';

// Self-hosted at build time by next/font (no runtime request to Google Fonts).
const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Buenas y Santas POS',
  description: 'Punto de venta de Buenas y Santas',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" className={plusJakartaSans.variable}>
      <body>
        <InputModalityGuard />
        {children}
      </body>
    </html>
  );
}
