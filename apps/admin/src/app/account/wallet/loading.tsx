import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountWalletSkeleton } from '@/components/customer-auth/account-skeletons';

export default function WalletLoading() {
  return (
    <AccountShell
      title="Ví của tôi"
      description="Quản lý số dư tài khoản, nạp tiền 24/7 qua VietQR và theo dõi lịch sử biến động số dư."
    >
      <AccountWalletSkeleton />
    </AccountShell>
  );
}
