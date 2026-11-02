import { describe, it, expect, vi } from 'vitest';
import { runReadOnlyDiagnostic } from './diagnostic.js';
describe('live diagnostic consent', () => {
  it('makes no network request without the CLI flag or a key', async () => {
    const transport = vi.fn();
    expect(
      (await runReadOnlyDiagnostic([], { SUMISTORE_PARTNER_API_KEY: 'private' }, transport))
        .exitCode,
    ).toBe(2);
    expect((await runReadOnlyDiagnostic(['--live-read-only'], {}, transport)).exitCode).toBe(2);
    expect(transport).not.toHaveBeenCalled();
  });
  it('never reports 401 as PASS and reveals only status/time/count', async () => {
    const transport = vi.fn(
      async () => new Response('private-account|private-password|private-key', { status: 401 }),
    );
    const result = await runReadOnlyDiagnostic(
      ['--live-read-only'],
      { SUMISTORE_PARTNER_API_KEY: 'private-key', LIVE_READ_ONLY_CONSENT: 'true' },
      transport,
    );
    expect(result.exitCode).toBe(1);
    expect(
      result.results.every((item) => item.status === 'error' && item.errorCode === 'unauthorized'),
    ).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/private-account|private-password|private-key/);
    expect(transport.mock.calls).toHaveLength(4);
  });
});
