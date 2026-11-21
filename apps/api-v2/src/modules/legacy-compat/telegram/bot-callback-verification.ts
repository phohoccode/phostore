import type { Context } from 'grammy';
const callbacks =
  /^(home|orders(?::[1-9][0-9]{0,4})?|support|help|terms|paysupport|cats:[1-9][0-9]{0,3}|list:(all|c[A-Za-z0-9_-]{18}):[1-9][0-9]{0,3}|(detail|qty):p[A-Za-z0-9_-]{18}|q:[A-Za-z0-9_-]{24}:[1-9][0-9]{0,6}:([1-5]|custom|change|pay)|pay(check|cancel|cancelconfirm|qr):[A-Za-z0-9_-]{24}|ordercancel(?:confirm|keep)?:SS[A-Z0-9]{1,32})$/;
export function isBotCallback(data: string): boolean {
  return (
    Buffer.byteLength(data, 'utf8') <= 64 &&
    (callbacks.test(data) ||
      /^(?:notice:)?(ordercheck|refundrequest|orderopen):SS[A-Z0-9]{1,32}$/.test(data) ||
      /^notice:support$/.test(data))
  );
}

/**
 * A customer-link `/start` must be handled before the normal Telegram profile
 * provisioning middleware. Provisioning first creates a standalone customer
 * for the Bot ID, which then makes the two-sided link look like a conflicting
 * identity owned by another customer.
 */
export function isCustomerTelegramLinkCommand(ctx: Context): boolean {
  return (
    ctx.hasCommand(['start', 'menu']) &&
    typeof ctx.match === 'string' &&
    ctx.match.trim().startsWith('link_')
  );
}
