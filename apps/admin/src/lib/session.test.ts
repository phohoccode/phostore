import test from 'node:test';
import assert from 'node:assert/strict';
import { getSupabasePasswordGrantKey } from './server/session';

test('password grant uses public Supabase key even when server keys are configured', () => {
  assert.equal(
    getSupabasePasswordGrantKey({
      NODE_ENV: 'test',
      SUPABASE_SECRET_KEY: 'sb_secret_server_only',
      SUPABASE_SERVICE_ROLE_KEY: 'service_role_server_only',
      SUPABASE_ANON_KEY: 'public_anon_key',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'public_anon_fallback',
    }),
    'public_anon_key',
  );
  assert.equal(
    getSupabasePasswordGrantKey({
      NODE_ENV: 'test',
      SUPABASE_SECRET_KEY: 'sb_secret_server_only',
      SUPABASE_SERVICE_ROLE_KEY: 'service_role_server_only',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'public_anon_fallback',
    }),
    'public_anon_fallback',
  );
  assert.equal(
    getSupabasePasswordGrantKey({
      NODE_ENV: 'test',
      SUPABASE_SECRET_KEY: 'sb_secret_server_only',
      SUPABASE_SERVICE_ROLE_KEY: 'service_role_server_only',
    }),
    undefined,
  );
});
