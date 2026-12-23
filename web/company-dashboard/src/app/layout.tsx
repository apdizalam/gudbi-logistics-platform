import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'GAARSI Company Dashboard', template: '%s · GAARSI Company Dashboard' },
  description: 'GAARSI - Smart Deliveries. Real-Time Tracking.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
