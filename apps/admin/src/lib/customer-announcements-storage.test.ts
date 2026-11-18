import test from 'node:test';
import assert from 'node:assert/strict';
import { customerAnnouncementsStorage } from './customer-announcements-storage';

test('customerAnnouncementsStorage - Bar dismissal and revision reset', () => {
  customerAnnouncementsStorage._clearMemory();
  const id = 'ann-bar-1';

  // Initially not dismissed
  assert.equal(customerAnnouncementsStorage.isBarDismissed(id, 1), false);

  // Dismiss revision 1
  customerAnnouncementsStorage.dismissBar(id, 1);
  assert.equal(customerAnnouncementsStorage.isBarDismissed(id, 1), true);

  // Revision 2 is NOT dismissed (revision reset)
  assert.equal(customerAnnouncementsStorage.isBarDismissed(id, 2), false);

  // Other items are not dismissed
  assert.equal(customerAnnouncementsStorage.isBarDismissed('other-bar', 1), false);
});

test('customerAnnouncementsStorage - Center read state and revision reset', () => {
  customerAnnouncementsStorage._clearMemory();
  const id1 = 'ann-center-1';
  const id2 = 'ann-center-2';

  // Initially unread
  assert.equal(customerAnnouncementsStorage.isCenterRead(id1, 1), false);
  assert.equal(customerAnnouncementsStorage.isCenterRead(id2, 1), false);

  // Mark id1 as read for revision 1
  customerAnnouncementsStorage.markCenterRead(id1, 1);
  assert.equal(customerAnnouncementsStorage.isCenterRead(id1, 1), true);
  assert.equal(customerAnnouncementsStorage.isCenterRead(id2, 1), false);

  // Revision 2 for id1 is unread
  assert.equal(customerAnnouncementsStorage.isCenterRead(id1, 2), false);

  // Mark all as read
  customerAnnouncementsStorage.markAllCenterRead([
    { id: id1, revision: 2 },
    { id: id2, revision: 1 },
  ]);
  assert.equal(customerAnnouncementsStorage.isCenterRead(id1, 2), true);
  assert.equal(customerAnnouncementsStorage.isCenterRead(id2, 1), true);
});

test('customerAnnouncementsStorage - Modal seen state and revision reset', () => {
  customerAnnouncementsStorage._clearMemory();
  const id = 'ann-modal-1';

  // Initially not seen
  assert.equal(customerAnnouncementsStorage.isModalSeen(id, 1), false);

  // Mark modal seen
  customerAnnouncementsStorage.markModalSeen(id, 1);
  assert.equal(customerAnnouncementsStorage.isModalSeen(id, 1), true);

  // Revision 2 has not been seen
  assert.equal(customerAnnouncementsStorage.isModalSeen(id, 2), false);
});

test('customerAnnouncementsStorage - In-memory fallback resilience when localStorage throws', () => {
  customerAnnouncementsStorage._clearMemory();

  // Mock a restricted environment where window.localStorage throws SecurityError
  const originalWindow = (global as any).window;
  (global as any).window = {
    get localStorage() {
      throw new Error('SecurityError: The operation is insecure.');
    },
  };

  try {
    const id = 'ann-fallback-1';
    assert.equal(customerAnnouncementsStorage.isBarDismissed(id, 1), false);
    customerAnnouncementsStorage.dismissBar(id, 1);
    assert.equal(customerAnnouncementsStorage.isBarDismissed(id, 1), true);
    assert.equal(customerAnnouncementsStorage.isBarDismissed(id, 2), false);

    assert.equal(customerAnnouncementsStorage.isModalSeen(id, 1), false);
    customerAnnouncementsStorage.markModalSeen(id, 1);
    assert.equal(customerAnnouncementsStorage.isModalSeen(id, 1), true);
  } finally {
    if (originalWindow === undefined) {
      delete (global as any).window;
    } else {
      (global as any).window = originalWindow;
    }
    customerAnnouncementsStorage._clearMemory();
  }
});
