import type { Metadata } from 'next';
import { Providers } from '@/components/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'FinCore – Simulated Digital Wallet & Double-Entry Ledger',
  description: 'Educational FinTech platform with simulated balances, double-entry ledger, and AI workflows.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
