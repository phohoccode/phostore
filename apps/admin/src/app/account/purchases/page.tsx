import { redirect } from 'next/navigation';

interface PurchasesRedirectPageProps {
  searchParams?: Record<string, string | string[] | undefined>;
}

export default function PurchasesRedirectPage({ searchParams }: PurchasesRedirectPageProps) {
  const query = new URLSearchParams();
  if (searchParams) {
    for (const [key, value] of Object.entries(searchParams)) {
      if (typeof value === 'string') {
        query.set(key, value);
      }
    }
  }
  const queryString = query.toString();
  redirect(`/account/orders${queryString ? `?${queryString}` : ''}`);
}
