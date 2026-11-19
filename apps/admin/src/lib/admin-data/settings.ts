import type {
  AdminSettingsDto,
  AdminSettingsPatch,
  BotContentDto,
  BotContentPatch,
  BotContentReset,
  BotContentPreview,
  BotCommandsDto,
} from '@sumistore/contracts';
import { errorFromResponse } from '../admin-feedback';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface SettingsDataProvider {
  getSettings(options?: RequestOptions): Promise<AdminSettingsDto>;
  updateSettings(patch: AdminSettingsPatch, options?: RequestOptions): Promise<AdminSettingsDto>;
  getBotContent(options?: RequestOptions): Promise<BotContentDto>;
  updateBotContent(patch: BotContentPatch, options?: RequestOptions): Promise<BotContentDto>;
  resetBotContent(reset: BotContentReset, options?: RequestOptions): Promise<BotContentDto>;
  previewBotContent(
    preview: BotContentPreview,
    options?: RequestOptions,
  ): Promise<{ example: true; label: string; parseMode: 'plain_text'; text: string }>;
  getBotCommands(options?: RequestOptions): Promise<BotCommandsDto>;
  syncBotCommands(input: { revision: number }, options?: RequestOptions): Promise<BotCommandsDto>;
}

export function createSettingsDataProvider(client: AdminQueryClient): SettingsDataProvider {
  const provider: SettingsDataProvider = {
    async getSettings(options) {
      return client.request<AdminSettingsDto>('settings', { signal: options?.signal });
    },
    async updateSettings(patch, options) {
      const settings = await client.request<AdminSettingsDto>('settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
        signal: options?.signal,
      });
      if (
        !settings?.values ||
        typeof settings.values.salesMaintenance !== 'boolean' ||
        typeof settings.values.catalogSyncIntervalSeconds !== 'number' ||
        typeof settings.values.botPollingEnabled !== 'boolean'
      )
        throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
      return settings;
    },
    async getBotContent(options) {
      return client.request<BotContentDto>('bot-content', { signal: options?.signal });
    },
    async updateBotContent(patch, options) {
      return client.request<BotContentDto>('bot-content', {
        method: 'PATCH',
        body: JSON.stringify(patch),
        signal: options?.signal,
      });
    },
    async resetBotContent(reset, options) {
      return client.request<BotContentDto>('bot-content/reset', {
        method: 'POST',
        body: JSON.stringify(reset),
        signal: options?.signal,
      });
    },
    async previewBotContent(preview, options) {
      return client.request<{
        example: true;
        label: string;
        parseMode: 'plain_text';
        text: string;
      }>('bot-content/preview', {
        method: 'POST',
        body: JSON.stringify(preview),
        signal: options?.signal,
      });
    },
    async getBotCommands(options) {
      return client.request<BotCommandsDto>('bot-commands', { signal: options?.signal });
    },
    async syncBotCommands(input, options) {
      return client.request<BotCommandsDto>('bot-commands/sync', {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options?.signal,
      });
    },
  };
  return provider;
}
