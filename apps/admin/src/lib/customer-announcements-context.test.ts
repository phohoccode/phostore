import test from 'node:test';
import assert from 'node:assert/strict';
import type { AnnouncementDto } from '@sumistore/contracts';
import { customerAnnouncementsStorage } from './customer-announcements-storage';

test('Customer announcements logic - placement isolation, priority sorting, and sequential dismissal', () => {
  customerAnnouncementsStorage._clearMemory();

  const mockAnnouncements: AnnouncementDto[] = [
    {
      id: 'ann-1',
      title: 'Khuyến mại 10%',
      body: 'Nội dung khuyến mại',
      kind: 'PROMOTION',
      placements: ['BAR', 'CENTER'],
      priority: 50,
      startsAt: '2026-11-18T00:00:00.000Z',
      endsAt: null,
      ctaLabel: 'Mua ngay',
      ctaUrl: '/products',
      revision: 1,
      createdAt: '2026-11-17T00:00:00.000Z',
      publishedAt: '2026-11-17T00:00:00.000Z',
    },
    {
      id: 'ann-2',
      title: 'Bảo trì khẩn cấp',
      body: 'Hệ thống bảo trì 30 phút',
      kind: 'MAINTENANCE',
      placements: ['BAR'],
      priority: 100,
      startsAt: '2026-11-18T01:00:00.000Z',
      endsAt: null,
      ctaLabel: null,
      ctaUrl: null,
      revision: 1,
      createdAt: '2026-11-17T00:00:00.000Z',
      publishedAt: '2026-11-17T01:00:00.000Z',
    },
    {
      id: 'ann-3',
      title: 'Cập nhật chính sách',
      body: 'Điều khoản sử dụng mới',
      kind: 'IMPORTANT',
      placements: ['MODAL', 'CENTER'],
      priority: 10,
      startsAt: '2026-11-18T02:00:00.000Z',
      endsAt: null,
      ctaLabel: 'Xem chính sách',
      ctaUrl: '/policies/terms',
      revision: 1,
      createdAt: '2026-11-17T00:00:00.000Z',
      publishedAt: '2026-11-17T02:00:00.000Z',
    },
    {
      id: 'ann-4',
      title: 'Thông báo thường',
      body: 'Chào mừng bạn đến với PhoStore',
      kind: 'INFO',
      placements: ['MODAL'],
      priority: 99,
      startsAt: '2026-11-18T03:00:00.000Z',
      endsAt: null,
      ctaLabel: null,
      ctaUrl: null,
      revision: 1,
      createdAt: '2026-11-17T00:00:00.000Z',
      publishedAt: '2026-11-17T03:00:00.000Z',
    },
  ];

  // 1. BAR placement filtering and priority ordering
  const barItems = mockAnnouncements
    .filter((item) => item.placements.includes('BAR'))
    .sort((a, b) => b.priority - a.priority);

  assert.equal(barItems.length, 2);
  assert.equal(barItems[0]?.id, 'ann-2'); // Priority 100
  assert.equal(barItems[1]?.id, 'ann-1'); // Priority 50

  // Active bar initially selects highest priority (ann-2)
  const getActiveBar = () => {
    return (
      barItems.find(
        (item) => !customerAnnouncementsStorage.isBarDismissed(item.id, item.revision),
      ) || null
    );
  };

  assert.equal(getActiveBar()?.id, 'ann-2');

  // When user dismisses ann-2, active bar falls back to next highest (ann-1)
  customerAnnouncementsStorage.dismissBar('ann-2', 1);
  assert.equal(getActiveBar()?.id, 'ann-1');

  // When user dismisses ann-1, no active bar remains
  customerAnnouncementsStorage.dismissBar('ann-1', 1);
  assert.equal(getActiveBar(), null);

  // 2. MODAL candidate ordering: IMPORTANT kind has precedence over higher priority non-important
  const modalCandidates = mockAnnouncements
    .filter((item) => item.placements.includes('MODAL'))
    .sort((a, b) => {
      if (a.kind === 'IMPORTANT' && b.kind !== 'IMPORTANT') return -1;
      if (b.kind === 'IMPORTANT' && a.kind !== 'IMPORTANT') return 1;
      return b.priority - a.priority;
    });

  assert.equal(modalCandidates.length, 2);
  assert.equal(modalCandidates[0]?.id, 'ann-3'); // IMPORTANT (even though priority is 10 vs ann-4's 99)
  assert.equal(modalCandidates[1]?.id, 'ann-4');

  // Modal active item: only 1 at a time
  const getActiveModal = () => {
    return (
      modalCandidates.find(
        (item) => !customerAnnouncementsStorage.isModalSeen(item.id, item.revision),
      ) || null
    );
  };

  assert.equal(getActiveModal()?.id, 'ann-3');
  // Marking ann-3 as seen moves queue to ann-4
  customerAnnouncementsStorage.markModalSeen('ann-3', 1);
  assert.equal(getActiveModal()?.id, 'ann-4');
  // Marking ann-4 as seen empties queue
  customerAnnouncementsStorage.markModalSeen('ann-4', 1);
  assert.equal(getActiveModal(), null);

  // 3. CENTER placement and unread count calculation
  const centerItems = mockAnnouncements.filter((item) => item.placements.includes('CENTER'));
  assert.equal(centerItems.length, 2); // ann-1 and ann-3

  const getUnreadCount = () => {
    return centerItems.filter(
      (item) => !customerAnnouncementsStorage.isCenterRead(item.id, item.revision),
    ).length;
  };

  assert.equal(getUnreadCount(), 2);
  customerAnnouncementsStorage.markCenterRead('ann-1', 1);
  assert.equal(getUnreadCount(), 1);
  customerAnnouncementsStorage.markCenterRead('ann-3', 1);
  assert.equal(getUnreadCount(), 0);
});
