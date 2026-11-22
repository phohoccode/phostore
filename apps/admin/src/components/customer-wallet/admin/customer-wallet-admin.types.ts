export interface AdminWalletTopupItem {
  id: string;
  customerId: string;
  amountVnd: number;
  currency: 'VND';
  status: string;
  reconciliationReason?: string | null;
  payosOrderCode: number;
  walletBalanceVnd: number;
  expiresAt: string;
  createdAt: string;
}

export interface AdminWalletLedgerItem {
  id: string;
  customerId: string;
  direction: 'CREDIT' | 'DEBIT';
  operationType: string;
  amountVnd: number;
  sourceType: string;
  sourceId: string;
  balanceBeforeVnd: number;
  balanceAfterVnd: number;
  createdAt: string;
}

export interface WalletReconciliationData {
  checkedAt: string;
  balanceMismatchCount: number;
  debitMismatchCount: number;
  topupMismatchCount: number;
  refundMismatchCount: number;
  topupsRequiringReviewCount: number;
}

export type CustomerWalletTabKey = 'topups' | 'ledger' | 'reconciliation' | 'refund';
