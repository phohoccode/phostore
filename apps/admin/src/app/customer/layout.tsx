import type { Metadata } from 'next';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Đơn hàng | SumiStore',
  manifest: null,
  appleWebApp: false,
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
