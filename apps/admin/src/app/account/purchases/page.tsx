import { redirect } from 'next/navigation';

interface PurchasesRedirectPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PurchasesRedirectPage({ searchParams }: PurchasesRedirectPageProps) {
  const query = new URLSearchParams();
  if (searchParams) {
    for (const [key, value] of Object.entries(await searchParams)) {
      if (typeof value === 'string') {
        query.set(key, value);
      }
    }
  }
  const queryString = query.toString();
  redirect(`/account/orders${queryString ? `?${queryString}` : ''}`);
}
