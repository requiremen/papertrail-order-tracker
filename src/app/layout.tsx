import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'PaperTrail order tracker',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <strong>PaperTrail</strong>
          <nav>
            <Link href="/">Ops orders</Link>
            <Link href="/today">Today&apos;s 10</Link>
            <Link href="/track">Customer status</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
