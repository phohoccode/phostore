import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSupabasePasswordGrant } from '../src/lib/server/session';

const userId = '00000000-0000-4000-8000-000000000001';

test('Supabase password grants accept short opaque refresh tokens', () => {
  const grant = parseSupabasePasswordGrant({
    access_token: 'access-token-value-12345',
    refresh_token: 'r',
    expires_in: 3600,
    user: { id: userId },
  });

  assert.equal(grant.refreshToken, 'r');
  assert.equal(grant.subject, userId);
  assert.equal(grant.expiresInSec, 3600);
});

test('Supabase password grant validation remains fail-closed for unusable tokens or identity', () => {
  for (const response of [
    { access_token: '', refresh_token: 'r', user: { id: userId } },
    { access_token: 'access-token-value-12345', refresh_token: ' ', user: { id: userId } },
    { access_token: 'access-token-value-12345', refresh_token: 'r', user: { id: 'not-a-uuid' } },
  ]) {
    assert.throws(() => parseSupabasePasswordGrant(response), /AUTH_PROVIDER_MALFORMED_RESPONSE/);
  }
});

test('invalid expiry does not create an already-expired session', () => {
  const grant = parseSupabasePasswordGrant({
    access_token: 'access-token-value-12345',
    refresh_token: 'r',
    expires_in: -1,
    user: { id: userId },
  });

  assert.equal(grant.expiresInSec, 3600);
});
