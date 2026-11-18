import assert from 'node:assert/strict';
import { test } from 'node:test';
import { announcementInputSchema, announcementPatchSchema } from './announcements.js';
import { AnnouncementService } from './announcements.js';
import { isolatedTestDatabase } from '@sumistore/database';
import { randomUUID } from 'node:crypto';

const valid = {
  title: 'Bảo trì hệ thống',
  body: 'Cửa hàng sẽ bảo trì lúc 02:00 UTC.',
  kind: 'MAINTENANCE' as const,
  placements: ['BAR', 'CENTER'] as const,
  ctaLabel: 'Xem sản phẩm',
  ctaUrl: '/products',
};

test('announcement validation accepts safe internal CTA and rejects unsafe or duplicate placements', () => {
  assert.equal(announcementInputSchema.safeParse(valid).success, true);
  assert.equal(
    announcementInputSchema.safeParse({ ...valid, ctaUrl: 'https://evil.example' }).success,
    false,
  );
  assert.equal(
    announcementInputSchema.safeParse({ ...valid, ctaUrl: '//evil.example' }).success,
    false,
  );
  assert.equal(
    announcementInputSchema.safeParse({ ...valid, ctaUrl: 'javascript:alert(1)' }).success,
    false,
  );
  assert.equal(
    announcementInputSchema.safeParse({ ...valid, body: '<script>alert(1)</script>' }).success,
    false,
  );
  assert.equal(
    announcementInputSchema.safeParse({ ...valid, placements: ['BAR', 'BAR'] }).success,
    false,
  );
  assert.equal(
    announcementInputSchema.safeParse({
      ...valid,
      endsAt: '2020-01-01T00:00:00Z',
      startsAt: '2021-01-01T00:00:00Z',
    }).success,
    false,
  );
});

test('announcement patch requires optimistic revision and validates changed CTA as a pair', () => {
  assert.equal(announcementPatchSchema.safeParse({ revision: 1, title: 'Mới' }).success, true);
  assert.equal(announcementPatchSchema.safeParse({ title: 'Mới' }).success, false);
  assert.equal(announcementPatchSchema.safeParse({ revision: 1, ctaLabel: 'Mở' }).success, false);
});

test('database visibility excludes draft, scheduled, expired and archived announcements', async () => {
  const db = await isolatedTestDatabase();
  try {
    const subject = randomUUID();
    await db.pool.query("INSERT INTO admin_users(auth_subject,role) VALUES($1,'OWNER')", [subject]);
    const service = new AnnouncementService(db.pool);
    const draft = await service.create({ ...valid, placements: ['CENTER'] }, subject);
    assert.equal((await service.listPublic()).items.length, 0);
    const active = await service.publish(draft.id, subject);
    assert.equal((await service.listPublic({ placement: 'CENTER' })).items[0]?.id, active.id);
    const scheduled = await service.create(
      { ...valid, title: 'Sắp tới', placements: ['BAR'], startsAt: '2999-01-01T00:00:00Z' },
      subject,
    );
    await service.publish(scheduled.id, subject);
    assert.equal(
      (await service.listPublic({ placement: 'BAR' })).items.some(
        (item) => item.id === scheduled.id,
      ),
      false,
    );
    await service.archive(active.id, subject);
    assert.equal(
      (await service.listPublic({ placement: 'CENTER' })).items.some(
        (item) => item.id === active.id,
      ),
      false,
    );
    await assert.rejects(
      () => service.patch(draft.id, { revision: 999, title: 'stale' }, subject),
      /ANNOUNCEMENT_CONFLICT/,
    );
  } finally {
    await db.close();
  }
});
