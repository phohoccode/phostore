import { AdminServerTransport, type AdminServerClientOptions } from './transport.js';
import { getAdminSession, requireAdmin, signOutAdmin, type AdminSession } from './auth.js';
import { composeAdminServerApi } from './domains/compose.js';
import type { AdminServerApi } from './domains/contracts.js';

export {
  AdminServerAuthError,
  AdminServerApiError,
  getAdminSession,
  requireAdmin,
  signOutAdmin,
} from './auth.js';
export type { AdminAccessToken, AdminSession, AdminSessionSource } from './auth.js';
export type { AdminServerClientOptions } from './transport.js';
export type {
  CatalogProductQuery,
  CatalogProductPatch,
  CatalogSyncInput,
  CatalogSyncStart,
  PaymentQuery,
  FulfillmentQuery,
  ReconciliationQuery,
  AdminOrderListQuery,
  AdminOrderResolutionQuery,
  AdminCustomerListQuery,
  AdminAnnouncementQuery,
  AdminOverviewQuery,
} from '@sumistore/contracts';
export type * from './domains/contracts.js';

/** Compatibility facade for the server SDK. Browser transport and UI projections live in Admin data provider. */
export class AdminServerClient implements AdminServerApi {
  getCatalogCategories: AdminServerApi['getCatalogCategories'];
  getCatalogOffers: AdminServerApi['getCatalogOffers'];
  getSupplierIds: AdminServerApi['getSupplierIds'];
  getCatalogSupplierHealth: AdminServerApi['getCatalogSupplierHealth'];
  syncCatalogSupplier: AdminServerApi['syncCatalogSupplier'];
  setCanbosoSalesEnabled: AdminServerApi['setCanbosoSalesEnabled'];
  setSupplierSalesEnabled: AdminServerApi['setSupplierSalesEnabled'];
  getCatalogProducts: AdminServerApi['getCatalogProducts'];
  getCatalogProductStats: AdminServerApi['getCatalogProductStats'];
  getCatalogProduct: AdminServerApi['getCatalogProduct'];
  updateCatalogProduct: AdminServerApi['updateCatalogProduct'];
  uploadCatalogProductImage: AdminServerApi['uploadCatalogProductImage'];
  removeCatalogProductImage: AdminServerApi['removeCatalogProductImage'];
  startCatalogSync: AdminServerApi['startCatalogSync'];
  getCatalogSyncRun: AdminServerApi['getCatalogSyncRun'];
  getCatalogSyncRuns: AdminServerApi['getCatalogSyncRuns'];
  getWallet: AdminServerApi['getWallet'];
  refreshWallet: AdminServerApi['refreshWallet'];
  getCanbosoProducts: AdminServerApi['getCanbosoProducts'];
  getSupplierRead: AdminServerApi['getSupplierRead'];
  getVuaviaStatus: AdminServerApi['getVuaviaStatus'];
  getVuaviaBalance: AdminServerApi['getVuaviaBalance'];
  getVuaviaProducts: AdminServerApi['getVuaviaProducts'];
  getVuaviaOrders: AdminServerApi['getVuaviaOrders'];
  getVuaviaOrder: AdminServerApi['getVuaviaOrder'];
  getVuaviaReconciliation: AdminServerApi['getVuaviaReconciliation'];
  refreshVuavia: AdminServerApi['refreshVuavia'];
  bindVuaviaReference: AdminServerApi['bindVuaviaReference'];
  getCanbosoBalance: AdminServerApi['getCanbosoBalance'];
  getCanbosoOrders: AdminServerApi['getCanbosoOrders'];
  refreshCanboso: AdminServerApi['refreshCanboso'];
  getCatalogHealth: AdminServerApi['getCatalogHealth'];
  listPayments: AdminServerApi['listPayments'];
  getPayment: AdminServerApi['getPayment'];
  getPaymentHealth: AdminServerApi['getPaymentHealth'];
  getPaymentMetrics: AdminServerApi['getPaymentMetrics'];
  getPaymentReconciliation: AdminServerApi['getPaymentReconciliation'];
  listFulfillments: AdminServerApi['listFulfillments'];
  getFulfillment: AdminServerApi['getFulfillment'];
  manualReviewFulfillment: AdminServerApi['manualReviewFulfillment'];
  retryFulfillmentDelivery: AdminServerApi['retryFulfillmentDelivery'];
  getFulfillmentHealth: AdminServerApi['getFulfillmentHealth'];
  getFulfillmentMetrics: AdminServerApi['getFulfillmentMetrics'];
  getFulfillmentReconciliation: AdminServerApi['getFulfillmentReconciliation'];
  listOrders: AdminServerApi['listOrders'];
  getOrder: AdminServerApi['getOrder'];
  listOrderResolutions: AdminServerApi['listOrderResolutions'];
  getOrderResolution: AdminServerApi['getOrderResolution'];
  updateOrderResolution: AdminServerApi['updateOrderResolution'];
  listCustomers: AdminServerApi['listCustomers'];
  getCustomer: AdminServerApi['getCustomer'];
  getOverview: AdminServerApi['getOverview'];
  getRevenueTimeline: AdminServerApi['getRevenueTimeline'];
  getSettings: AdminServerApi['getSettings'];
  listAnnouncements: AdminServerApi['listAnnouncements'];
  listDiscountCodes: AdminServerApi['listDiscountCodes'];
  getDiscountCode: AdminServerApi['getDiscountCode'];
  createDiscountCode: AdminServerApi['createDiscountCode'];
  updateDiscountCode: AdminServerApi['updateDiscountCode'];
  patchDiscountCode: AdminServerApi['patchDiscountCode'];
  getAnnouncement: AdminServerApi['getAnnouncement'];
  createAnnouncement: AdminServerApi['createAnnouncement'];
  updateAnnouncement: AdminServerApi['updateAnnouncement'];
  publishAnnouncement: AdminServerApi['publishAnnouncement'];
  archiveAnnouncement: AdminServerApi['archiveAnnouncement'];
  getBotContent: AdminServerApi['getBotContent'];
  getBotCommands: AdminServerApi['getBotCommands'];
  updateBotContent: AdminServerApi['updateBotContent'];
  resetBotContent: AdminServerApi['resetBotContent'];
  previewBotContent: AdminServerApi['previewBotContent'];
  syncBotCommands: AdminServerApi['syncBotCommands'];
  updateSettings: AdminServerApi['updateSettings'];
  constructor(private readonly options: AdminServerClientOptions) {
    const api = composeAdminServerApi(new AdminServerTransport(options));
    this.getCatalogCategories = api.getCatalogCategories;
    this.getCatalogOffers = api.getCatalogOffers;
    this.getSupplierIds = api.getSupplierIds;
    this.getCatalogSupplierHealth = api.getCatalogSupplierHealth;
    this.syncCatalogSupplier = api.syncCatalogSupplier;
    this.setCanbosoSalesEnabled = api.setCanbosoSalesEnabled;
    this.setSupplierSalesEnabled = api.setSupplierSalesEnabled;
    this.getCatalogProducts = api.getCatalogProducts;
    this.getCatalogProductStats = api.getCatalogProductStats;
    this.getCatalogProduct = api.getCatalogProduct;
    this.updateCatalogProduct = api.updateCatalogProduct;
    this.uploadCatalogProductImage = api.uploadCatalogProductImage;
    this.removeCatalogProductImage = api.removeCatalogProductImage;
    this.startCatalogSync = api.startCatalogSync;
    this.getCatalogSyncRun = api.getCatalogSyncRun;
    this.getCatalogSyncRuns = api.getCatalogSyncRuns;
    this.getWallet = api.getWallet;
    this.refreshWallet = api.refreshWallet;
    this.getCanbosoProducts = api.getCanbosoProducts;
    this.getSupplierRead = api.getSupplierRead;
    this.getVuaviaStatus = api.getVuaviaStatus;
    this.getVuaviaBalance = api.getVuaviaBalance;
    this.getVuaviaProducts = api.getVuaviaProducts;
    this.getVuaviaOrders = api.getVuaviaOrders;
    this.getVuaviaOrder = api.getVuaviaOrder;
    this.getVuaviaReconciliation = api.getVuaviaReconciliation;
    this.refreshVuavia = api.refreshVuavia;
    this.bindVuaviaReference = api.bindVuaviaReference;
    this.getCanbosoBalance = api.getCanbosoBalance;
    this.getCanbosoOrders = api.getCanbosoOrders;
    this.refreshCanboso = api.refreshCanboso;
    this.getCatalogHealth = api.getCatalogHealth;
    this.listPayments = api.listPayments;
    this.getPayment = api.getPayment;
    this.getPaymentHealth = api.getPaymentHealth;
    this.getPaymentMetrics = api.getPaymentMetrics;
    this.getPaymentReconciliation = api.getPaymentReconciliation;
    this.listFulfillments = api.listFulfillments;
    this.getFulfillment = api.getFulfillment;
    this.manualReviewFulfillment = api.manualReviewFulfillment;
    this.retryFulfillmentDelivery = api.retryFulfillmentDelivery;
    this.getFulfillmentHealth = api.getFulfillmentHealth;
    this.getFulfillmentMetrics = api.getFulfillmentMetrics;
    this.getFulfillmentReconciliation = api.getFulfillmentReconciliation;
    this.listOrders = api.listOrders;
    this.getOrder = api.getOrder;
    this.listOrderResolutions = api.listOrderResolutions;
    this.getOrderResolution = api.getOrderResolution;
    this.updateOrderResolution = api.updateOrderResolution;
    this.listCustomers = api.listCustomers;
    this.getCustomer = api.getCustomer;
    this.getOverview = api.getOverview;
    this.getRevenueTimeline = api.getRevenueTimeline;
    this.getSettings = api.getSettings;
    this.listAnnouncements = api.listAnnouncements;
    this.listDiscountCodes = api.listDiscountCodes;
    this.getDiscountCode = api.getDiscountCode;
    this.createDiscountCode = api.createDiscountCode;
    this.updateDiscountCode = api.updateDiscountCode;
    this.patchDiscountCode = api.patchDiscountCode;
    this.getAnnouncement = api.getAnnouncement;
    this.createAnnouncement = api.createAnnouncement;
    this.updateAnnouncement = api.updateAnnouncement;
    this.publishAnnouncement = api.publishAnnouncement;
    this.archiveAnnouncement = api.archiveAnnouncement;
    this.getBotContent = api.getBotContent;
    this.getBotCommands = api.getBotCommands;
    this.updateBotContent = api.updateBotContent;
    this.resetBotContent = api.resetBotContent;
    this.previewBotContent = api.previewBotContent;
    this.syncBotCommands = api.syncBotCommands;
    this.updateSettings = api.updateSettings;
  }
  async getAdminSession() {
    return getAdminSession(this.options.session);
  }
  async requireAdmin(): Promise<AdminSession> {
    const session = await requireAdmin(this.options.session);
    // This GET is the backend membership/role check; local cookie presence is not authorization.
    await this.getCatalogHealth(session);
    return session;
  }
  async signOut() {
    return signOutAdmin(this.options.session);
  }
}

export function createAdminServerClient(options: AdminServerClientOptions): AdminServerClient {
  if (typeof window !== 'undefined') throw new Error('ADMIN_SERVER_ONLY');
  return new AdminServerClient(options);
}
export * from './session.js';
