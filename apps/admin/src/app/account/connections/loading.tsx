import React from 'react';
import { AccountShell } from '@/components/customer-auth/account-shell';
import { AccountConnectionsSkeleton } from '@/components/customer-auth/account-skeletons';

export default function ConnectionsLoading() {
  return (
    <AccountShell
      title="Liên kết tài khoản"
      description="Xem trạng thái kết nối các phương thức đăng nhập và đồng bộ hóa đơn hàng Telegram."
    >
      <AccountConnectionsSkeleton />
    </AccountShell>
  );
}
