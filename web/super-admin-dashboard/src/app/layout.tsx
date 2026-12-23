import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'GAARSI Super Admin', template: '%s · GAARSI Super Admin' },
  description: 'GAARSI - Smart Deliveries. Real-Time Tracking.',
  // Internal platform console: keep it out of search engines.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
