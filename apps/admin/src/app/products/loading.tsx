import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeaderSkeleton, ProductsLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function ProductsLoading() {
  return (
    <AdminShell title="Sản phẩm" isLoading={true}>
      <div className="space-y-5">
        <PageHeaderSkeleton hasBadge actionWidths={['w-24', 'w-44']} />
        <ProductsLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
