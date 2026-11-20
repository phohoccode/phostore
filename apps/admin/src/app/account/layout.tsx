import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getCustomerSession } from '@/lib/server/customer-auth';
export const dynamic = 'force-dynamic';
export default async function CustomerAccountLayout({ children }: { children: React.ReactNode }) {
  const request = new Request('http://customer.local/account', {
    headers: { cookie: (await cookies()).toString() },
  });
  const session = await getCustomerSession(request);
  if (!session) redirect('/login?next=%2Faccount');
  return <>{children}</>;
}
