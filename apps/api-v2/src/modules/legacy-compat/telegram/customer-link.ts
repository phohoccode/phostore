import { createHash } from 'node:crypto';
import type { CustomerIdentityRepository } from '@sumistore/database';

/** Preserve repository error codes so the handler can distinguish conflicts. */
export function customerTelegramLinkConfirmer(
  repository: Pick<CustomerIdentityRepository, 'confirmBotLink'>,
): (token: string, telegramUserId: string) => Promise<boolean> {
  return async (token, telegramUserId) => {
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error('LINK_CHALLENGE_INVALID');
    await repository.confirmBotLink(
      createHash('sha256').update(token).digest('hex'),
      telegramUserId,
    );
    return true;
  };
}
