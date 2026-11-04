import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { ProductsLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function ProductsLoading() {
  return (
    <AdminShell
      title="Sản phẩm & Danh mục"
      subtitle="Quản lý danh mục sản phẩm từ đối tác SumiStore và giá bán niêm yết"
      isLoading={true}
    >
      <div className="space-y-6">
        <ProductsLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
