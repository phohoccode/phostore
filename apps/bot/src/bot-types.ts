import { type BotContentValues } from '@sumistore/contracts';
import type { CustomerReadRepository } from '@sumistore/customer';
import { type PaymentEngine } from '@sumistore/payments';
import { Bot, type Context } from 'grammy';
import * as ui from './presenters.js';
import { UserRateLimit } from './reliability.js';
export type BotRuntimeOptions = {
  token: string;
  pollingEnabled: boolean;
  /** Optional live Admin switch check. Env remains the deployment capability gate. */
  pollingEnabledCheck?: () => Promise<boolean>;
  updateMode: 'polling' | 'webhook';
  webhookUrl?: string;
  testMode?: boolean;
  testUserIds?: string[];
  repository?: CustomerReadRepository;
  content?: ui.StoreContent;
  reply?: (ctx: Context, text: string, options?: Record<string, unknown>) => Promise<unknown>;
  acquirePolling?: () => Promise<() => Promise<void>>;
  rateLimit?: UserRateLimit;
  payments?: PaymentEngine;
  paymentMaintenanceLock?: (
    work: (context: { assertHeld: () => void }) => Promise<void>,
  ) => Promise<boolean>;
  orderLinks?: (owner: string, publicCodes: string[]) => Promise<Record<string, string>>;
  loadContent?: () => Promise<BotContentValues>;
  pollingHealth?: (ready: boolean) => Promise<void>;
  confirmCustomerTelegramLink?: (token: string, telegramUserId: string) => Promise<boolean>;
};
export type BotRuntime = { bot: Bot; startPolling: () => Promise<void>; stopPolling: () => void };
export type BotTrace = { correlationId: string; outcome: string };

export type BotHandlerDependencies = {
  options: BotRuntimeOptions;
  repository: CustomerReadRepository | undefined;
  drafts: CustomerReadRepository['drafts'] | undefined;
  content: ui.StoreContent;
  traces: WeakMap<Context, BotTrace>;
  show: (ctx: Context, screen: ui.Screen) => Promise<void>;
  phaseFor: (ctx: Context) => (event: string, durationMs: number, outcome: string) => void;
  paymentCall: <T>(ctx: Context, method: string, call: () => Promise<T>) => Promise<T>;
  presentPayment: (ctx: Context, task: () => Promise<number | undefined>) => Promise<void>;
};
