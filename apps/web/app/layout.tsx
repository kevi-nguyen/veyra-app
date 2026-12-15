import type { Metadata } from 'next';

import { SITE_URL } from '../src/lib/site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Veyra — Compose your taste world', template: '%s · Veyra' },
  description: 'Compose and publish a distinctive visual world.',
  openGraph: {
    siteName: 'Veyra',
    type: 'website',
    title: 'Veyra — Compose your taste world',
    description: 'Compose and publish a distinctive visual world.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
