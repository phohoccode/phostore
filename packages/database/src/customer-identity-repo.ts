import type { PoolClient } from 'pg';
import {
  IDENTITY_SELECT_FIELDS,
  acquireAuthLock,
  assertCustomerAuthUuid,
  mapIdentityRow,
  normalizeCustomerEmail,
  withCustomerAuthTx,
  type CustomerAuthContext,
  type CustomerAuthPool,
  type CustomerIdentity,
  type CustomerIdentityProvider,
} from './customer-auth-types.js';

/** Persists a verified TELEGRAM_BOT identity inside an already locked customer transaction. */
export async function ensureTelegramBotIdentityInTx(
  client: PoolClient,
  customerId: string,
  telegramUserId: string,
  email: string | null,
  hasBotOwnerColumn: boolean,
): Promise<CustomerIdentity> {
  if (!hasBotOwnerColumn) {
    await client.query('UPDATE customers SET telegram_user_id=$2 WHERE id=$1', [
      customerId,
      telegramUserId,
    ]);
  }
  const existing = (
    await client.query(
      `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,c.email
       FROM customer_identities i JOIN customers c ON c.id=i.customer_id
       WHERE i.provider='TELEGRAM_BOT' AND i.provider_subject=$1`,
      [telegramUserId],
    )
  ).rows[0];
  if (existing && String(existing.customer_id) !== customerId)
    throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
  if (existing) return mapIdentityRow(existing);
  const created = (
    await client.query(
      `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at)
       VALUES($1,'TELEGRAM_BOT',$2,now())
       RETURNING id,customer_id,provider,provider_subject,verified_at`,
      [customerId, telegramUserId],
    )
  ).rows[0]!;
  return mapIdentityRow({ ...created, email });
}

/** Manages customer identity records, provider bindings, and password credential flags. */
export class CustomerIdentityRepo {
  constructor(private readonly pool: CustomerAuthPool) {}

  async provisionSupabaseIdentity(input: {
    subject: string;
    email: string | null;
    verified: boolean;
    hasPassword?: boolean;
  }): Promise<CustomerIdentity> {
    assertCustomerAuthUuid(input.subject, 'CUSTOMER_AUTH_SUBJECT_INVALID');
    const normalizedEmail = normalizeCustomerEmail(input.email);
    return withCustomerAuthTx(this.pool, async (client) => {
      await acquireAuthLock(client, `customer-auth:SUPABASE:${input.subject}`);
      const existing = (
        await client.query(
          `SELECT ${IDENTITY_SELECT_FIELDS}
           FROM customer_identities i JOIN customers c ON c.id=i.customer_id
           WHERE i.provider='SUPABASE' AND i.provider_subject=$1 FOR UPDATE OF i,c`,
          [input.subject],
        )
      ).rows[0];
      if (existing) {
        await client.query(
          `UPDATE customer_identities
           SET verified_at=CASE WHEN $2::boolean THEN COALESCE(verified_at,now()) ELSE verified_at END,
               has_password=CASE WHEN $3::boolean THEN true ELSE has_password END,
               password_set_at=CASE WHEN $3::boolean THEN COALESCE(password_set_at, now()) ELSE password_set_at END
           WHERE id=$1`,
          [existing.id, input.verified, Boolean(input.hasPassword)],
        );
        if (normalizedEmail && existing.email !== normalizedEmail)
          await client.query('UPDATE customers SET email=$2 WHERE id=$1', [
            existing.customer_id,
            normalizedEmail,
          ]);
        const refreshed = (
          await client.query(
            `SELECT ${IDENTITY_SELECT_FIELDS}
             FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.id=$1`,
            [existing.id],
          )
        ).rows[0]!;
        return mapIdentityRow(refreshed);
      }
      const customer = (
        await client.query('INSERT INTO customers(email) VALUES($1) RETURNING id', [
          normalizedEmail,
        ])
      ).rows[0]!;
      const created = (
        await client.query(
          `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at,has_password,password_set_at)
           VALUES($1,'SUPABASE',$2,CASE WHEN $3::boolean THEN now() ELSE NULL END,$4,CASE WHEN $4 THEN now() ELSE NULL END)
           RETURNING id,customer_id,provider,provider_subject,verified_at,has_password,password_set_at`,
          [customer.id, input.subject, input.verified, Boolean(input.hasPassword)],
        )
      ).rows[0]!;
      return mapIdentityRow({ ...created, email: normalizedEmail });
    });
  }

  async getSupabaseIdentity(subject: string): Promise<CustomerIdentity | null> {
    const row = (
      await this.pool.query(
        `SELECT ${IDENTITY_SELECT_FIELDS}
         FROM customer_identities i JOIN customers c ON c.id=i.customer_id
         WHERE i.provider='SUPABASE' AND i.provider_subject=$1`,
        [subject],
      )
    ).rows[0];
    return row ? mapIdentityRow(row) : null;
  }

  private async getAuthContext(
    predicate: string,
    value: string,
  ): Promise<CustomerAuthContext | null> {
    const row = (
      await this.pool.query(
        `SELECT ${IDENTITY_SELECT_FIELDS},
                COALESCE(array_agg(DISTINCT linked.provider ORDER BY linked.provider)
                  FILTER (WHERE linked.provider IS NOT NULL), '{}') AS linked_providers,
                EXISTS (
                  SELECT 1 FROM customer_identities password_identity
                  WHERE password_identity.customer_id=i.customer_id
                    AND password_identity.provider='SUPABASE'
                    AND password_identity.has_password=true
                ) AS customer_has_password
         FROM customer_identities i
         JOIN customers c ON c.id=i.customer_id
         LEFT JOIN customer_identities linked ON linked.customer_id=i.customer_id
         WHERE i.provider='SUPABASE' AND ${predicate}
         GROUP BY i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,i.has_password,i.password_set_at,c.email`,
        [value],
      )
    ).rows[0];
    if (!row) return null;
    return {
      identity: mapIdentityRow(row),
      linkedProviders: (row.linked_providers as CustomerIdentityProvider[]).map(
        String,
      ) as CustomerIdentityProvider[],
      hasPassword: Boolean(row.customer_has_password),
    };
  }

  getCustomerAuthContextByCustomerId(customerId: string): Promise<CustomerAuthContext | null> {
    return this.getAuthContext('i.customer_id=$1::uuid', customerId);
  }

  getCustomerAuthContextBySubject(subject: string): Promise<CustomerAuthContext | null> {
    return this.getAuthContext('i.provider_subject=$1', subject);
  }

  async getProvidersForCustomer(customerId: string): Promise<CustomerIdentityProvider[]> {
    const rows = (
      await this.pool.query(
        `SELECT provider FROM customer_identities WHERE customer_id=$1 ORDER BY provider`,
        [customerId],
      )
    ).rows as { provider: CustomerIdentityProvider }[];
    return rows.map((row) => row.provider);
  }

  async hasPasswordCredential(customerId: string): Promise<boolean> {
    const row = (
      await this.pool.query(
        `SELECT EXISTS (
          SELECT 1 FROM customer_identities
          WHERE customer_id = $1 AND provider = 'SUPABASE' AND has_password = true
        ) AS has_password`,
        [customerId],
      )
    ).rows[0];
    return Boolean(row?.has_password);
  }

  async setPasswordCredential(customerId: string, hasPassword: boolean): Promise<void> {
    await this.pool.query(
      `UPDATE customer_identities
       SET has_password = $2,
           password_set_at = CASE WHEN $2 THEN COALESCE(password_set_at, now()) ELSE NULL END,
           updated_at = now()
       WHERE customer_id = $1 AND provider = 'SUPABASE'`,
      [customerId, hasPassword],
    );
  }

  async provisionSupabaseIdentityWithProvider(input: {
    subject: string;
    email: string | null;
    verified: boolean;
    provider?: Exclude<CustomerIdentityProvider, 'SUPABASE'>;
    providerSubject?: string;
    hasPassword?: boolean;
  }): Promise<{ supabase: CustomerIdentity; provider: CustomerIdentity | null }> {
    assertCustomerAuthUuid(input.subject, 'CUSTOMER_AUTH_SUBJECT_INVALID');
    const normalizedEmail = normalizeCustomerEmail(input.email);
    if (input.provider && (!input.providerSubject || input.providerSubject.length > 320))
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return withCustomerAuthTx(this.pool, async (client) => {
      await acquireAuthLock(client, `customer-auth:SUPABASE:${input.subject}`);
      if (input.provider && input.providerSubject)
        await acquireAuthLock(client, `customer-auth:${input.provider}:${input.providerSubject}`);
      const supabaseRow = (
        await client.query(
          `SELECT ${IDENTITY_SELECT_FIELDS} FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.provider='SUPABASE' AND i.provider_subject=$1 FOR UPDATE OF i,c`,
          [input.subject],
        )
      ).rows[0];
      const providerRow =
        input.provider && input.providerSubject
          ? (
              await client.query(
                `SELECT ${IDENTITY_SELECT_FIELDS} FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE i.provider=$1 AND i.provider_subject=$2 FOR UPDATE OF i,c`,
                [input.provider, input.providerSubject],
              )
            ).rows[0]
          : undefined;
      // OIDC subjects are opaque, even when they contain only decimal digits.
      const providerCustomerId = providerRow?.customer_id;
      if (
        supabaseRow &&
        providerCustomerId &&
        String(supabaseRow.customer_id) !== String(providerCustomerId)
      )
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (
        (input.provider === 'GOOGLE' || input.provider === 'TELEGRAM_OIDC') &&
        providerRow &&
        !supabaseRow
      )
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      const customerId = String(
        supabaseRow?.customer_id ??
          providerRow?.customer_id ??
          (
            await client.query('INSERT INTO customers(email) VALUES($1) RETURNING id', [
              normalizedEmail,
            ])
          ).rows[0].id,
      );
      if (normalizedEmail && (!supabaseRow || supabaseRow.email !== normalizedEmail))
        await client.query('UPDATE customers SET email=$2 WHERE id=$1', [
          customerId,
          normalizedEmail,
        ]);
      if (supabaseRow && input.hasPassword === true && !supabaseRow.has_password) {
        await client.query(
          `UPDATE customer_identities
           SET has_password = true,
               password_set_at = COALESCE(password_set_at, now()),
               updated_at = now()
           WHERE id = $1`,
          [supabaseRow.id],
        );
        supabaseRow.has_password = true;
      }
      const supabase = supabaseRow
        ? mapIdentityRow(supabaseRow)
        : mapIdentityRow(
            (
              await client.query(
                `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at,has_password,password_set_at) VALUES($1,'SUPABASE',$2,CASE WHEN $3::boolean THEN now() ELSE NULL END,$4,CASE WHEN $4 THEN now() ELSE NULL END) RETURNING id,customer_id,provider,provider_subject,verified_at,has_password,password_set_at`,
                [customerId, input.subject, input.verified, Boolean(input.hasPassword)],
              )
            ).rows[0],
          );
      const provider = providerRow
        ? mapIdentityRow(providerRow)
        : input.provider && input.providerSubject
          ? mapIdentityRow(
              (
                await client.query(
                  `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,$2,$3,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
                  [customerId, input.provider, input.providerSubject],
                )
              ).rows[0],
            )
          : null;
      return {
        supabase: { ...supabase, email: normalizedEmail ?? supabase.email },
        provider: provider ? { ...provider, email: normalizedEmail ?? provider.email } : null,
      };
    });
  }

  async linkIdentity(input: {
    customerId: string;
    provider: Exclude<CustomerIdentityProvider, 'SUPABASE'>;
    providerSubject: string;
    verifiedAt?: Date;
  }): Promise<CustomerIdentity> {
    assertCustomerAuthUuid(input.customerId, 'CUSTOMER_ID_INVALID');
    if (!input.providerSubject || input.providerSubject.length > 320)
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return withCustomerAuthTx(this.pool, async (client) => {
      await acquireAuthLock(client, `customer-auth:${input.provider}:${input.providerSubject}`);
      const customer = (
        await client.query('SELECT id FROM customers WHERE id=$1 FOR SHARE', [input.customerId])
      ).rows[0];
      if (!customer) throw new Error('CUSTOMER_NOT_FOUND');
      const existing = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,c.email
           FROM customer_identities i JOIN customers c ON c.id=i.customer_id
           WHERE i.provider=$1 AND i.provider_subject=$2 FOR UPDATE OF i`,
          [input.provider, input.providerSubject],
        )
      ).rows[0];
      if (existing && String(existing.customer_id) !== input.customerId)
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (existing) return mapIdentityRow(existing);
      const created = (
        await client.query(
          `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at)
           VALUES($1,$2,$3,$4) RETURNING id,customer_id,provider,provider_subject,verified_at`,
          [input.customerId, input.provider, input.providerSubject, input.verifiedAt ?? new Date()],
        )
      ).rows[0]!;
      return mapIdentityRow({ ...created, email: null });
    });
  }

  async linkVerifiedSupabaseAndProvider(input: {
    customerId: string;
    subject: string;
    email: string | null;
    provider: Exclude<CustomerIdentityProvider, 'SUPABASE' | 'TELEGRAM_BOT'>;
    providerSubject: string;
  }): Promise<{ supabase: CustomerIdentity; provider: CustomerIdentity }> {
    assertCustomerAuthUuid(input.customerId, 'CUSTOMER_AUTH_SUBJECT_INVALID');
    assertCustomerAuthUuid(input.subject, 'CUSTOMER_AUTH_SUBJECT_INVALID');
    if (!input.providerSubject || input.providerSubject.length > 320)
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    const normalizedEmail = input.email?.trim().toLowerCase() || null;
    return withCustomerAuthTx(this.pool, async (client) => {
      await acquireAuthLock(client, `customer-link:${input.customerId}`);
      await acquireAuthLock(client, `customer-auth:SUPABASE:${input.subject}`);
      await acquireAuthLock(client, `customer-auth:${input.provider}:${input.providerSubject}`);
      const owner = (
        await client.query('SELECT id,email FROM customers WHERE id=$1 FOR UPDATE', [
          input.customerId,
        ])
      ).rows[0];
      if (!owner) throw new Error('CUSTOMER_NOT_FOUND');
      const existing = (
        await client.query(
          `SELECT i.id,i.customer_id,i.provider,i.provider_subject,i.verified_at,c.email FROM customer_identities i JOIN customers c ON c.id=i.customer_id WHERE (i.provider='SUPABASE' AND i.provider_subject=$1) OR (i.provider=$2 AND i.provider_subject=$3) FOR UPDATE OF i,c`,
          [input.subject, input.provider, input.providerSubject],
        )
      ).rows;
      if (existing.some((row) => String(row.customer_id) !== input.customerId))
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      if (normalizedEmail && owner.email !== normalizedEmail)
        await client.query('UPDATE customers SET email=$2 WHERE id=$1', [
          input.customerId,
          normalizedEmail,
        ]);
      const supabaseRow =
        existing.find((row) => row.provider === 'SUPABASE') ??
        (
          await client.query(
            `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,'SUPABASE',$2,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
            [input.customerId, input.subject],
          )
        ).rows[0];
      const providerRow =
        existing.find((row) => row.provider === input.provider) ??
        (
          await client.query(
            `INSERT INTO customer_identities(customer_id,provider,provider_subject,verified_at) VALUES($1,$2,$3,now()) RETURNING id,customer_id,provider,provider_subject,verified_at`,
            [input.customerId, input.provider, input.providerSubject],
          )
        ).rows[0];
      return {
        supabase: { ...mapIdentityRow(supabaseRow), email: normalizedEmail ?? owner.email },
        provider: { ...mapIdentityRow(providerRow), email: normalizedEmail ?? owner.email },
      };
    });
  }

  async linkBotIdentity(input: {
    customerId: string;
    telegramUserId: string;
  }): Promise<CustomerIdentity> {
    if (!/^[0-9a-f-]{36}$/i.test(input.customerId) || !/^\d{1,30}$/.test(input.telegramUserId))
      throw new Error('CUSTOMER_IDENTITY_SUBJECT_INVALID');
    return withCustomerAuthTx(this.pool, async (client) => {
      await acquireAuthLock(client, `customer-link:TELEGRAM_BOT:${input.telegramUserId}`);
      const owner = (
        await client.query('SELECT id,email FROM customers WHERE id=$1 FOR UPDATE', [
          input.customerId,
        ])
      ).rows[0];
      if (!owner) throw new Error('CUSTOMER_NOT_FOUND');
      const botOwner = (
        await client.query('SELECT id FROM customers WHERE telegram_user_id=$1 FOR UPDATE', [
          input.telegramUserId,
        ])
      ).rows[0];
      if (botOwner && String(botOwner.id) !== input.customerId)
        throw new Error('ACCOUNT_MERGE_REVIEW_REQUIRED');
      return ensureTelegramBotIdentityInTx(
        client,
        input.customerId,
        input.telegramUserId,
        owner.email,
        Boolean(botOwner),
      );
    });
  }
}
