import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException, ConflictException, Inject, Injectable, ServiceUnavailableException,
} from '@nestjs/common';
import { confirmBotLinkInTransaction } from '@sumistore/database/customer-auth';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { TelegramWriteDatabaseService } from '../../common/database/telegram-write-database.service.js';
import { customerId } from '../checkout/checkout.model.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class TelegramLinkService {
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(TelegramWriteDatabaseService) private readonly writer: TelegramWriteDatabaseService,
  ) {}

  create(subject: string) {
    const botUsername = this.config.API_V2_TELEGRAM_BOT_USERNAME;
    if (!botUsername) throw new ServiceUnavailableException('TELEGRAM_BOT_NOT_CONFIGURED');
    return this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      const token = randomBytes(32).toString('base64url');
      const row = (await db.query<{ expires_at: Date }>(
        `INSERT INTO customer_identity_link_challenges(token_hash,customer_id,expires_at)
         VALUES($1,$2,clock_timestamp()+interval '10 minutes') RETURNING expires_at`,
        [digest(token), owner],
      )).rows[0]!;
      return { botStartPayload: 'link_' + token, botUsername, expiresAt: row.expires_at.toISOString() };
    }, true);
  }

  confirm(token: string, telegramUserId: string) {
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token))
      throw new BadRequestException('LINK_CHALLENGE_INVALID');
    return this.writer.transaction(async (db) => {
      try {
        const result = await confirmBotLinkInTransaction(db, digest(token), telegramUserId,
          async (client, sourceId) => (await client.query(
            'SELECT 1 FROM api_v2_checkout_intents WHERE customer_id=$1 LIMIT 1', [sourceId],
          )).rows.length > 0,
        );
        await db.query(
          `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
           VALUES('API_V2_TELEGRAM_LINK_CONFIRMED','customer',$1,'{"source":"api-v2"}'::jsonb)`,
          [result.customerId],
        );
      } catch (error) {
        if (error instanceof Error && error.message === 'ACCOUNT_MERGE_REVIEW_REQUIRED')
          throw new ConflictException(error.message);
        if (error instanceof Error && error.message === 'LINK_CHALLENGE_INVALID')
          throw new BadRequestException(error.message);
        throw error;
      }
    }, true);
  }
}
