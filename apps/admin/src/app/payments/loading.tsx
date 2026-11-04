import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { PaymentsLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function PaymentsLoading() {
  return (
    <AdminShell
      title="Thanh toán payOS & Đối soát"
      subtitle="Quản lý giao dịch VietQR payOS và trạng thái tuân thủ chính sách nền tảng"
      isLoading={true}
    >
      <div className="space-y-6">
        <PaymentsLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
