import type { Pool } from 'pg';
import type {
  CustomerAuthContext,
  CustomerAuthSessionRecord,
  CustomerAuthStateProvider,
  CustomerAuthStateRecord,
  CustomerBotLinkChallenge,
  CustomerIdentity,
  CustomerIdentityProvider,
} from './customer-auth-types.js';
import { CustomerIdentityRepo } from './customer-identity-repo.js';
import { CustomerSessionRepo } from './customer-session-repo.js';
import { CustomerChallengeRepo } from './customer-challenge-repo.js';

export type {
  CustomerIdentityProvider,
  CustomerAuthStateProvider,
  CustomerIdentity,
  CustomerAuthContext,
  CustomerAuthSessionRecord,
  CustomerAuthStateRecord,
  CustomerBotLinkChallenge,
} from './customer-auth-types.js';
export { CustomerIdentityRepo } from './customer-identity-repo.js';
export { CustomerSessionRepo } from './customer-session-repo.js';
export { CustomerChallengeRepo } from './customer-challenge-repo.js';

/** Compatibility facade composing identity, session, and challenge aggregate repositories. */
export class CustomerIdentityRepository {
  readonly identities: CustomerIdentityRepo;
  readonly sessions: CustomerSessionRepo;
  readonly challenges: CustomerChallengeRepo;

  constructor(pool: Pick<Pool, 'query' | 'connect'>) {
    this.identities = new CustomerIdentityRepo(pool);
    this.sessions = new CustomerSessionRepo(pool);
    this.challenges = new CustomerChallengeRepo(pool);
  }

  provisionSupabaseIdentity(input: {
    subject: string;
    email: string | null;
    verified: boolean;
    hasPassword?: boolean;
  }): Promise<CustomerIdentity> {
    return this.identities.provisionSupabaseIdentity(input);
  }

  getSupabaseIdentity(subject: string): Promise<CustomerIdentity | null> {
    return this.identities.getSupabaseIdentity(subject);
  }

  getCustomerAuthContextByCustomerId(customerId: string): Promise<CustomerAuthContext | null> {
    return this.identities.getCustomerAuthContextByCustomerId(customerId);
  }

  getCustomerAuthContextBySubject(subject: string): Promise<CustomerAuthContext | null> {
    return this.identities.getCustomerAuthContextBySubject(subject);
  }

  getProvidersForCustomer(customerId: string): Promise<CustomerIdentityProvider[]> {
    return this.identities.getProvidersForCustomer(customerId);
  }

  hasPasswordCredential(customerId: string): Promise<boolean> {
    return this.identities.hasPasswordCredential(customerId);
  }

  setPasswordCredential(customerId: string, hasPassword: boolean): Promise<void> {
    return this.identities.setPasswordCredential(customerId, hasPassword);
  }

  provisionSupabaseIdentityWithProvider(input: {
    subject: string;
    email: string | null;
    verified: boolean;
    provider?: Exclude<CustomerIdentityProvider, 'SUPABASE'>;
    providerSubject?: string;
    hasPassword?: boolean;
  }): Promise<{ supabase: CustomerIdentity; provider: CustomerIdentity | null }> {
    return this.identities.provisionSupabaseIdentityWithProvider(input);
  }

  linkIdentity(input: {
    customerId: string;
    provider: Exclude<CustomerIdentityProvider, 'SUPABASE'>;
    providerSubject: string;
    verifiedAt?: Date;
  }): Promise<CustomerIdentity> {
    return this.identities.linkIdentity(input);
  }

  linkVerifiedSupabaseAndProvider(input: {
    customerId: string;
    subject: string;
    email: string | null;
    provider: Exclude<CustomerIdentityProvider, 'SUPABASE' | 'TELEGRAM_BOT'>;
    providerSubject: string;
  }): Promise<{ supabase: CustomerIdentity; provider: CustomerIdentity }> {
    return this.identities.linkVerifiedSupabaseAndProvider(input);
  }

  linkBotIdentity(input: {
    customerId: string;
    telegramUserId: string;
  }): Promise<CustomerIdentity> {
    return this.identities.linkBotIdentity(input);
  }

  createSession(record: {
    sessionHash: string;
    customerId: string;
    authSubject: string;
    accessTokenCiphertext: string;
    refreshTokenCiphertext: string;
    csrfTokenHash: string;
    expiresAt: Date;
    accessExpiresAt?: Date;
  }): Promise<void> {
    return this.sessions.createSession(record);
  }

  getSession(sessionHash: string): Promise<CustomerAuthSessionRecord | null> {
    return this.sessions.getSession(sessionHash);
  }

  refreshSession(
    sessionHash: string,
    refresh: (current: CustomerAuthSessionRecord) => Promise<{
      accessTokenCiphertext: string;
      refreshTokenCiphertext: string;
      accessExpiresAt: Date;
    } | null>,
  ): Promise<CustomerAuthSessionRecord | null> {
    return this.sessions.refreshSession(sessionHash, refresh);
  }

  cleanupExpiredAuthData(): Promise<void> {
    return this.sessions.cleanupExpiredAuthData();
  }

  rotateSessionAfterPasswordChange(
    customerId: string,
    currentHash: string,
    nextHash: string,
  ): Promise<Date> {
    return this.sessions.rotateSessionAfterPasswordChange(customerId, currentHash, nextHash);
  }

  revokeSession(sessionHash: string): Promise<void> {
    return this.sessions.revokeSession(sessionHash);
  }

  consumeRateLimit(bucket: string, max: number): Promise<void> {
    return this.sessions.consumeRateLimit(bucket, max);
  }

  createAuthState(record: {
    stateHash: string;
    provider: CustomerAuthStateProvider;
    codeVerifierCiphertext: string | null;
    nonceHash: string | null;
    customerId?: string | null;
    sessionHash?: string | null;
    nextPath: string;
    expiresAt: Date;
  }): Promise<void> {
    return this.challenges.createAuthState(record);
  }

  consumeAuthState(stateHash: string): Promise<CustomerAuthStateRecord | null> {
    return this.challenges.consumeAuthState(stateHash);
  }

  createBotLinkChallenge(record: {
    tokenHash: string;
    customerId: string;
    expiresAt: Date;
  }): Promise<void> {
    return this.challenges.createBotLinkChallenge(record);
  }

  consumeBotLinkChallenge(
    tokenHash: string,
    telegramUserId: string,
  ): Promise<CustomerBotLinkChallenge | null> {
    return this.challenges.consumeBotLinkChallenge(tokenHash, telegramUserId);
  }

  confirmBotLink(tokenHash: string, telegramUserId: string): Promise<CustomerIdentity> {
    return this.challenges.confirmBotLink(tokenHash, telegramUserId);
  }
}
