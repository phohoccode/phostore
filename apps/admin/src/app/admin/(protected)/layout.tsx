import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  applicationName: 'PhoStore Admin',
  title: 'PhoStore Admin — Hệ thống quản trị',
  description: 'Giao diện quản trị hệ thống PhoStore',
};

/**
 * Server-owned authorization boundary for every Admin page. The client guard
 * remains in AdminShell for session expiry UX, while this boundary prevents
 * unauthenticated HTML from being rendered or streamed for /admin/**.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const cookieHeader = (await cookies()).toString();
  const request = new Request('http://admin.local/admin', {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
  });
  const session = await getSession(request);

  if (!session) {
    redirect('/admin/login?redirect=%2Fadmin');
  }

  return <>{children}</>;
}
