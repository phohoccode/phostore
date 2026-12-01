import { AlertCircle, Layers, Package, Sparkles } from 'lucide-react';
import { KpiCard } from '@/components/KpiCard';

import type { ProductStatsProps } from './types';

export function ProductStats({
  totalProducts,
  activeProducts,
  outOfStockProducts,
  attentionProducts,
}: ProductStatsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      <KpiCard
        title="Tổng sản phẩm từ kho"
        value={totalProducts === null ? '—' : `${totalProducts} gói`}
        subValue="Danh mục đối tác cung ứng"
        icon={Layers}
        variant="default"
      />
      <KpiCard
        title="Đang bật bán"
        value={activeProducts === null ? '—' : `${activeProducts} gói`}
        subValue="Hiển thị cho khách mua"
        icon={Package}
        variant="success"
      />
      <KpiCard
        title="Hết hàng kho gốc"
        value={outOfStockProducts === null ? '—' : `${outOfStockProducts} gói`}
        subValue="Tạm dừng bán tự động"
        icon={AlertCircle}
        variant={outOfStockProducts !== null && outOfStockProducts > 0 ? 'danger' : 'default'}
      />
      <KpiCard
        title="Cần thiết lập / Chú ý"
        value={attentionProducts === null ? '—' : `${attentionProducts} gói`}
        subValue="Chưa đặt giá / Lãi mỏng"
        icon={Sparkles}
        variant={attentionProducts !== null && attentionProducts > 0 ? 'warning' : 'default'}
      />
    </div>
  );
}
