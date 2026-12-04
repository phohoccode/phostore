/** Stable entry point for VND wallet projections; vendor mapping and UI policy are separate. */
export type {
  SupplierWalletStatusTone,
  SupplierWalletThresholdInfo,
  SupplierWalletOptions,
  SupplierWalletInput,
  SupplierWalletViewModel,
} from './supplier-wallet-model';
export { createSupplierWalletViewModel, walletThresholdVnd } from './supplier-wallet-model';
export {
  toSumiStoreWalletViewModel,
  toCanbosoWalletViewModel,
  toVuaviaWalletViewModel,
  toNghienaiWalletViewModel,
  toLehaiWalletViewModel,
} from './supplier-wallet-adapters';
