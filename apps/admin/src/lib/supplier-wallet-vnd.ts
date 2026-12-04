import type {
  CatalogReadSnapshot,
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';
import {
  toSumiStoreWalletViewModel,
  toCanbosoWalletViewModel,
  toVuaviaWalletViewModel,
  toNghienaiWalletViewModel,
  toLehaiWalletViewModel,
  walletThresholdVnd,
} from './supplier-wallet';
/** VND display policy only. Never converts FX or changes supplier purchase money. */
export function supplierWalletsVnd(input: {
  sumi: CatalogWalletDto | null;
  canboso: CanbosoWalletSnapshot | null;
  vuavia: VuaviaReadSnapshot | null;
  nghienai?: CatalogReadSnapshot | null;
  lehai?: CatalogReadSnapshot | null;
  errors?: {
    sumi?: string | null;
    canboso?: string | null;
    vuavia?: string | null;
    nghienai?: string | null;
    lehai?: string | null;
  };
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
    nghienai: toNghienaiWalletViewModel(input.nghienai ?? null, input.errors?.nghienai, {
      thresholdVnd: threshold,
    }),
    lehai: toLehaiWalletViewModel(input.lehai ?? null, input.errors?.lehai, {
      thresholdVnd: threshold,
    }),
  };
}
