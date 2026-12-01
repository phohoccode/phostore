import {
  isValidSupplierSyncInterval,
  isValidSupplierSyncIntervals,
  type AdminSettingsDto,
  type AdminSettingsPatch,
} from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { AdminServerApiError } from '../auth.js';

export interface SettingsAdminApi {
  getSettings(): Promise<AdminSettingsDto>;
  getBotContent(): Promise<import('@sumistore/contracts').BotContentDto>;
  getBotCommands(): Promise<import('@sumistore/contracts').BotCommandsDto>;
  updateBotContent(
    input: import('@sumistore/contracts').BotContentPatch,
  ): Promise<import('@sumistore/contracts').BotContentDto>;
  resetBotContent(
    input: import('@sumistore/contracts').BotContentReset,
  ): Promise<import('@sumistore/contracts').BotContentDto>;
  previewBotContent(
    input: import('@sumistore/contracts').BotContentPreview,
  ): Promise<{ example: true; label: string; parseMode: 'plain_text'; text: string }>;
  syncBotCommands(input: {
    revision: number;
  }): Promise<import('@sumistore/contracts').BotCommandsDto>;
  updateSettings(patch: AdminSettingsPatch): Promise<AdminSettingsDto>;
}

export function createSettingsAdminApi(transport: AdminServerTransport): SettingsAdminApi {
  const provider: SettingsAdminApi = {
    async getSettings() {
      return transport.get('/admin/settings');
    },
    async getBotContent() {
      return transport.get('/admin/bot-content');
    },
    async getBotCommands() {
      return transport.get('/admin/bot-commands');
    },
    async updateBotContent(input) {
      return transport.request('PATCH', '/admin/bot-content', undefined, input);
    },
    async resetBotContent(input) {
      return transport.request('POST', '/admin/bot-content/reset', undefined, input);
    },
    async previewBotContent(input) {
      return transport.request('POST', '/admin/bot-content/preview', undefined, input);
    },
    async syncBotCommands(input) {
      return transport.request('POST', '/admin/bot-commands/sync', undefined, input, 30000);
    },
    async updateSettings(patch) {
      if (typeof patch.salesMaintenance !== 'boolean')
        throw new AdminServerApiError('INVALID_SETTINGS_PATCH', 400, null);
      if (
        patch.catalogSyncIntervalSeconds !== undefined &&
        !isValidSupplierSyncInterval(patch.catalogSyncIntervalSeconds)
      )
        throw new AdminServerApiError('INVALID_SETTINGS_PATCH', 400, null);
      if (
        patch.supplierSyncIntervals !== undefined &&
        !isValidSupplierSyncIntervals(patch.supplierSyncIntervals)
      )
        throw new AdminServerApiError('INVALID_SETTINGS_PATCH', 400, null);
      for (const value of [patch.paymentEnabled, patch.purchaseEnabled, patch.botPollingEnabled])
        if (value !== undefined && typeof value !== 'boolean')
          throw new AdminServerApiError('INVALID_SETTINGS_PATCH', 400, null);
      return transport.request('PATCH', '/admin/settings', undefined, patch);
    },
  };
  return provider;
}
