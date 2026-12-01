import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Amp3D Studio — OpenSchem 2D/3D CAD & Walkthrough',
  description:
    'Zero-API-cost parametric 2D floor plan drafting and 3D walkthrough studio powered by OpenSchem.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-sky-500/30">{children}</body>
    </html>
  );
}
