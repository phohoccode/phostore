import type {
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';
import {
  toSumiStoreWalletViewModel,
  toCanbosoWalletViewModel,
  toVuaviaWalletViewModel,
  walletThresholdVnd,
} from './supplier-wallet';
/** VND display policy only. Never converts FX or changes supplier purchase money. */
export function supplierWalletsVnd(input: {
  sumi: CatalogWalletDto | null;
  canboso: CanbosoWalletSnapshot | null;
  vuavia: VuaviaReadSnapshot | null;
  errors?: { sumi?: string | null; canboso?: string | null; vuavia?: string | null };
}) {
  const threshold = walletThresholdVnd(input.sumi?.lowBalanceThresholdVnd);
  return {
    thresholdVnd: threshold,
    sumi: toSumiStoreWalletViewModel(input.sumi, input.errors?.sumi),
    canboso: toCanbosoWalletViewModel(input.canboso, input.errors?.canboso, {
      thresholdVnd: threshold,
    }),
    vuavia: toVuaviaWalletViewModel(input.vuavia, input.errors?.vuavia, {
      thresholdVnd: threshold,
    }),
  };
}
