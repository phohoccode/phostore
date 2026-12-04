'use client';

import { AdminQueryClient } from './admin-query-client';
import { composeAdminDataProvider } from './admin-data/compose';
import type { AdminDataProvider } from './admin-data/contracts';

export type * from './admin-data/contracts';
export {
  AdminApiError,
  AdminAuthRequiredError,
  AdminConflictError,
  AdminSupplierConsentMissingError,
  AdminBackendUnavailableError,
} from './admin-errors';
export { AdminQueryClient } from './admin-query-client';

/** Compatibility facade: all methods are bound domain functions, sharing a single transport. */
export class LiveAdminDataProvider implements AdminDataProvider {
  getRevenueTimeline: AdminDataProvider['getRevenueTimeline'];
  getCatalogCategories: AdminDataProvider['getCatalogCategories'];
  getCatalogSupplierIds: AdminDataProvider['getCatalogSupplierIds'];
  getCatalogProducts: AdminDataProvider['getCatalogProducts'];
  getCatalogProductStats: AdminDataProvider['getCatalogProductStats'];
  getCatalogOffers: AdminDataProvider['getCatalogOffers'];
  getSupplierIds: AdminDataProvider['getSupplierIds'];
  getCatalogSupplierHealth: AdminDataProvider['getCatalogSupplierHealth'];
  syncCatalogSupplier: AdminDataProvider['syncCatalogSupplier'];
  setCanbosoSalesEnabled: AdminDataProvider['setCanbosoSalesEnabled'];
  setSupplierSalesEnabled: AdminDataProvider['setSupplierSalesEnabled'];
  getCatalogProduct: AdminDataProvider['getCatalogProduct'];
  updateCatalogProduct: AdminDataProvider['updateCatalogProduct'];
  uploadCatalogProductImage: AdminDataProvider['uploadCatalogProductImage'];
  removeCatalogProductImage: AdminDataProvider['removeCatalogProductImage'];
  getSupplierWallet: AdminDataProvider['getSupplierWallet'];
  refreshSupplierWallet: AdminDataProvider['refreshSupplierWallet'];
  getSupplierRead: AdminDataProvider['getSupplierRead'];
  getCanbosoProducts: AdminDataProvider['getCanbosoProducts'];
  getCanbosoBalance: AdminDataProvider['getCanbosoBalance'];
  getCanbosoOrders: AdminDataProvider['getCanbosoOrders'];
  refreshCanboso: AdminDataProvider['refreshCanboso'];
  getVuaviaStatus: AdminDataProvider['getVuaviaStatus'];
  getVuaviaBalance: AdminDataProvider['getVuaviaBalance'];
  getVuaviaProducts: AdminDataProvider['getVuaviaProducts'];
  getVuaviaOrders: AdminDataProvider['getVuaviaOrders'];
  getVuaviaOrder: AdminDataProvider['getVuaviaOrder'];
  getVuaviaReconciliation: AdminDataProvider['getVuaviaReconciliation'];
  refreshVuavia: AdminDataProvider['refreshVuavia'];
  bindVuaviaReference: AdminDataProvider['bindVuaviaReference'];
  getNghienaiStatus: AdminDataProvider['getNghienaiStatus'];
  getNghienaiBalance: AdminDataProvider['getNghienaiBalance'];
  refreshNghienai: AdminDataProvider['refreshNghienai'];
  getLehaiStatus: AdminDataProvider['getLehaiStatus'];
  getLehaiBalance: AdminDataProvider['getLehaiBalance'];
  refreshLehai: AdminDataProvider['refreshLehai'];
  getCatalogSyncRun: AdminDataProvider['getCatalogSyncRun'];
  getCatalogSyncRuns: AdminDataProvider['getCatalogSyncRuns'];
  triggerCatalogSync: AdminDataProvider['triggerCatalogSync'];
  getCatalogHealth: AdminDataProvider['getCatalogHealth'];
  getPayments: AdminDataProvider['getPayments'];
  getPayment: AdminDataProvider['getPayment'];
  getPaymentSummary: AdminDataProvider['getPaymentSummary'];
  getPaymentHealth: AdminDataProvider['getPaymentHealth'];
  getPaymentReconciliation: AdminDataProvider['getPaymentReconciliation'];
  getFulfillments: AdminDataProvider['getFulfillments'];
  getFulfillment: AdminDataProvider['getFulfillment'];
  getFulfillmentHealth: AdminDataProvider['getFulfillmentHealth'];
  getFulfillmentMetrics: AdminDataProvider['getFulfillmentMetrics'];
  getFulfillmentReconciliation: AdminDataProvider['getFulfillmentReconciliation'];
  manualReviewFulfillment: AdminDataProvider['manualReviewFulfillment'];
  retryFulfillmentDelivery: AdminDataProvider['retryFulfillmentDelivery'];
  getOrders: AdminDataProvider['getOrders'];
  getOrder: AdminDataProvider['getOrder'];
  getOrderResolutions: AdminDataProvider['getOrderResolutions'];
  getOrderResolution: AdminDataProvider['getOrderResolution'];
  updateOrderResolution: AdminDataProvider['updateOrderResolution'];
  getCustomers: AdminDataProvider['getCustomers'];
  getCustomer: AdminDataProvider['getCustomer'];
  getBadges: AdminDataProvider['getBadges'];
  getOverview: AdminDataProvider['getOverview'];
  getSettings: AdminDataProvider['getSettings'];
  updateSettings: AdminDataProvider['updateSettings'];
  getBotContent: AdminDataProvider['getBotContent'];
  updateBotContent: AdminDataProvider['updateBotContent'];
  resetBotContent: AdminDataProvider['resetBotContent'];
  previewBotContent: AdminDataProvider['previewBotContent'];
  getBotCommands: AdminDataProvider['getBotCommands'];
  syncBotCommands: AdminDataProvider['syncBotCommands'];
  getAnnouncements: AdminDataProvider['getAnnouncements'];
  getAnnouncement: AdminDataProvider['getAnnouncement'];
  createAnnouncement: AdminDataProvider['createAnnouncement'];
  updateAnnouncement: AdminDataProvider['updateAnnouncement'];
  publishAnnouncement: AdminDataProvider['publishAnnouncement'];
  archiveAnnouncement: AdminDataProvider['archiveAnnouncement'];
  getDiscountCodes: AdminDataProvider['getDiscountCodes'];
  getDiscountCode: AdminDataProvider['getDiscountCode'];
  createDiscountCode: AdminDataProvider['createDiscountCode'];
  updateDiscountCode: AdminDataProvider['updateDiscountCode'];
  patchDiscountCode: AdminDataProvider['patchDiscountCode'];

  constructor(csrfToken?: string | null) {
    const provider = composeAdminDataProvider(new AdminQueryClient({ csrfToken }));
    this.getRevenueTimeline = provider.getRevenueTimeline;
    this.getCatalogCategories = provider.getCatalogCategories;
    this.getCatalogSupplierIds = provider.getCatalogSupplierIds;
    this.getCatalogProducts = provider.getCatalogProducts;
    this.getCatalogProductStats = provider.getCatalogProductStats;
    this.getCatalogOffers = provider.getCatalogOffers;
    this.getSupplierIds = provider.getSupplierIds;
    this.getCatalogSupplierHealth = provider.getCatalogSupplierHealth;
    this.syncCatalogSupplier = provider.syncCatalogSupplier;
    this.setCanbosoSalesEnabled = provider.setCanbosoSalesEnabled;
    this.setSupplierSalesEnabled = provider.setSupplierSalesEnabled;
    this.getCatalogProduct = provider.getCatalogProduct;
    this.updateCatalogProduct = provider.updateCatalogProduct;
    this.uploadCatalogProductImage = provider.uploadCatalogProductImage;
    this.removeCatalogProductImage = provider.removeCatalogProductImage;
    this.getSupplierWallet = provider.getSupplierWallet;
    this.refreshSupplierWallet = provider.refreshSupplierWallet;
    this.getSupplierRead = provider.getSupplierRead;
    this.getCanbosoProducts = provider.getCanbosoProducts;
    this.getCanbosoBalance = provider.getCanbosoBalance;
    this.getCanbosoOrders = provider.getCanbosoOrders;
    this.refreshCanboso = provider.refreshCanboso;
    this.getVuaviaStatus = provider.getVuaviaStatus;
    this.getVuaviaBalance = provider.getVuaviaBalance;
    this.getVuaviaProducts = provider.getVuaviaProducts;
    this.getVuaviaOrders = provider.getVuaviaOrders;
    this.getVuaviaOrder = provider.getVuaviaOrder;
    this.getVuaviaReconciliation = provider.getVuaviaReconciliation;
    this.refreshVuavia = provider.refreshVuavia;
    this.bindVuaviaReference = provider.bindVuaviaReference;
    this.getNghienaiStatus = provider.getNghienaiStatus;
    this.getNghienaiBalance = provider.getNghienaiBalance;
    this.refreshNghienai = provider.refreshNghienai;
    this.getLehaiStatus = provider.getLehaiStatus;
    this.getLehaiBalance = provider.getLehaiBalance;
    this.refreshLehai = provider.refreshLehai;
    this.getCatalogSyncRun = provider.getCatalogSyncRun;
    this.getCatalogSyncRuns = provider.getCatalogSyncRuns;
    this.triggerCatalogSync = provider.triggerCatalogSync;
    this.getCatalogHealth = provider.getCatalogHealth;
    this.getPayments = provider.getPayments;
    this.getPayment = provider.getPayment;
    this.getPaymentSummary = provider.getPaymentSummary;
    this.getPaymentHealth = provider.getPaymentHealth;
    this.getPaymentReconciliation = provider.getPaymentReconciliation;
    this.getFulfillments = provider.getFulfillments;
    this.getFulfillment = provider.getFulfillment;
    this.getFulfillmentHealth = provider.getFulfillmentHealth;
    this.getFulfillmentMetrics = provider.getFulfillmentMetrics;
    this.getFulfillmentReconciliation = provider.getFulfillmentReconciliation;
    this.manualReviewFulfillment = provider.manualReviewFulfillment;
    this.retryFulfillmentDelivery = provider.retryFulfillmentDelivery;
    this.getOrders = provider.getOrders;
    this.getOrder = provider.getOrder;
    this.getOrderResolutions = provider.getOrderResolutions;
    this.getOrderResolution = provider.getOrderResolution;
    this.updateOrderResolution = provider.updateOrderResolution;
    this.getCustomers = provider.getCustomers;
    this.getCustomer = provider.getCustomer;
    this.getBadges = provider.getBadges;
    this.getOverview = provider.getOverview;
    this.getSettings = provider.getSettings;
    this.updateSettings = provider.updateSettings;
    this.getBotContent = provider.getBotContent;
    this.updateBotContent = provider.updateBotContent;
    this.resetBotContent = provider.resetBotContent;
    this.previewBotContent = provider.previewBotContent;
    this.getBotCommands = provider.getBotCommands;
    this.syncBotCommands = provider.syncBotCommands;
    this.getAnnouncements = provider.getAnnouncements;
    this.getAnnouncement = provider.getAnnouncement;
    this.createAnnouncement = provider.createAnnouncement;
    this.updateAnnouncement = provider.updateAnnouncement;
    this.publishAnnouncement = provider.publishAnnouncement;
    this.archiveAnnouncement = provider.archiveAnnouncement;
    this.getDiscountCodes = provider.getDiscountCodes;
    this.getDiscountCode = provider.getDiscountCode;
    this.createDiscountCode = provider.createDiscountCode;
    this.updateDiscountCode = provider.updateDiscountCode;
    this.patchDiscountCode = provider.patchDiscountCode;
  }
}

export function getAdminDataProvider(
  _ignoredMode?: string,
  csrfToken?: string | null,
): AdminDataProvider {
  return new LiveAdminDataProvider(csrfToken);
}
