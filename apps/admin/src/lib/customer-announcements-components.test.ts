(process.env as Record<string, string | undefined>).NODE_ENV = 'test';
if (typeof (globalThis as unknown as { self?: unknown }).self === 'undefined') {
  (globalThis as unknown as { self: unknown }).self = globalThis;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AnnouncementBar } from '../components/announcements/announcement-bar';
import { AnnouncementModal } from '../components/announcements/announcement-modal';
import { NotificationCenterPopover } from '../components/announcements/notification-center-popover';
import { AnnouncementPreviewDialog } from '../components/announcements/announcement-preview-dialog';
import { AdminDialog, AdminConfirmDialog } from '../components/AdminDialog';
import { MarkdownContent } from '../components/MarkdownContent';
import { AnnouncementsListSkeleton } from '../components/announcements/announcements-skeleton';
import { AnnouncementInboxRow } from '../components/announcements/announcement-inbox-row';
import { AnnouncementDetailDrawer } from '../components/announcements/announcement-detail-drawer';
import type { AnnouncementDto } from '@sumistore/contracts';

test('AnnouncementPreviewDialog renders device controls and placement tabs', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(AnnouncementPreviewDialog, {
        isOpen: true,
        onClose: () => {},
        title: 'Khuyến mại lớn 20%',
        body: 'Giảm giá toàn bộ tài khoản học tập',
        kind: 'PROMOTION',
        placements: ['BAR', 'CENTER', 'MODAL'],
        ctaLabel: 'Xem ngay',
        ctaUrl: '/products',
      }),
    );
  });

  const root = renderer.root;
  // Assert dialog rendered
  const dialog = root.findByProps({ role: 'dialog' });
  assert.ok(dialog);

  // Assert title content is displayed in preview
  const textContent = JSON.stringify(renderer.toJSON());
  assert.ok(textContent.includes('Khuyến mại lớn 20%'));
  assert.ok(textContent.includes('Giảm giá toàn bộ tài khoản học tập'));
  assert.ok(textContent.includes('Xem ngay'));
});

test('AnnouncementBar returns null when no active bar announcement exists', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(AnnouncementBar));
  });

  // Since context has default empty announcements, AnnouncementBar renders null
  assert.equal(renderer.toJSON(), null);
});

test('AnnouncementModal returns null when no active modal announcement exists', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(AnnouncementModal));
  });

  // Since context has default empty announcements, AnnouncementModal renders null
  assert.equal(renderer.toJSON(), null);
});

test('NotificationCenterPopover renders bell trigger button with accessible label', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(NotificationCenterPopover));
  });

  const root = renderer.root;
  const button = root.findByProps({ 'aria-label': 'Thông báo' });
  assert.ok(button);
  assert.equal(button.props['aria-haspopup'], 'dialog');
});

test('AdminDialog renders with portal, accessible dialog role and modal animation classes', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(
        AdminDialog,
        {
          isOpen: true,
          onClose: () => {},
          title: 'Hộp thoại xác nhận',
          subtitle: 'Mô tả chi tiết',
          size: 'md',
        },
        React.createElement('p', null, 'Nội dung hộp thoại'),
      ),
    );
  });

  const root = renderer.root;
  const dialog = root.findByProps({ role: 'dialog' });
  assert.ok(dialog);
  assert.equal(dialog.props['aria-modal'], 'true');
  assert.ok(dialog.props.className.includes('animate-dialog-modal'));

  const textContent = JSON.stringify(renderer.toJSON());
  assert.ok(textContent.includes('Hộp thoại xác nhận'));
  assert.ok(textContent.includes('Mô tả chi tiết'));
  assert.ok(textContent.includes('Nội dung hộp thoại'));
});

test('AdminConfirmDialog renders action buttons, intent classes, and details', () => {
  let confirmed = false;
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(AdminConfirmDialog, {
        isOpen: true,
        onClose: () => {},
        onConfirm: () => {
          confirmed = true;
        },
        intent: 'danger',
        title: 'Ẩn thông báo khỏi Website?',
        description: 'Thông báo sẽ không còn xuất hiện.',
        confirmText: 'Xác nhận ẩn',
        cancelText: 'Hủy bỏ',
        details: React.createElement('span', null, 'Tiêu đề: Thông báo thử nghiệm'),
      }),
    );
  });

  const textContent = JSON.stringify(renderer.toJSON());
  assert.ok(textContent.includes('Ẩn thông báo khỏi Website?'));
  assert.ok(textContent.includes('Thông báo sẽ không còn xuất hiện.'));
  assert.ok(textContent.includes('Xác nhận ẩn'));
  assert.ok(textContent.includes('Hủy bỏ'));
  assert.ok(textContent.includes('Tiêu đề: Thông báo thử nghiệm'));

  const root = renderer.root;
  const buttons = root.findAllByType('button');
  const confirmBtn = buttons.find((b) => JSON.stringify(b.props).includes('Xác nhận ẩn'));
  assert.ok(confirmBtn);

  act(() => {
    confirmBtn.props.onClick();
  });
  assert.equal(confirmed, true);
});

test('MarkdownContent renders rich Markdown and plain text bullets safely', () => {
  let renderer!: ReactTestRenderer;
  const sampleMarkdown = `
### 🛠 THÔNG BÁO BẢO TRÌ HỆ THỐNG
Kính gửi Quý khách hàng.

PhoStore sẽ tiến hành bảo trì nhằm nâng cao hiệu suất.

- **Thời gian**: 00:00 - 02:00
- **Lưu ý**: Một số giao dịch có thể tạm hoãn

Website: [PhoStore](https://phostore.shop/)
`;

  act(() => {
    renderer = create(
      React.createElement(MarkdownContent, {
        content: sampleMarkdown,
        compact: true,
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('THÔNG BÁO BẢO TRÌ HỆ THỐNG'));
  assert.ok(jsonStr.includes('Thời gian'));
  assert.ok(jsonStr.includes('https://phostore.shop/'));
  assert.ok(jsonStr.includes('markdown-content'));
});

test('MarkdownContent renders fallback text when content is empty', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(MarkdownContent, {
        content: null,
        fallbackText: 'Chưa có thông báo chi tiết.',
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('Chưa có thông báo chi tiết.'));
});

test('MarkdownContent supports custom components override for popover compact rendering', () => {
  let renderer!: ReactTestRenderer;
  const sampleMarkdown = `## ƯU ĐÃI CHATGPT PLUS JSON 5H\nPhoStore triển khai chương trình **mua càng nhiều – nhận càng nhiều** dành riêng cho sản phẩm...`;

  act(() => {
    renderer = create(
      React.createElement(MarkdownContent, {
        content: sampleMarkdown,
        compact: true,
        components: {
          h2: ({ children }: { children?: React.ReactNode }) =>
            React.createElement('strong', { className: 'font-bold' }, children, ' '),
          p: ({ children }: { children?: React.ReactNode }) =>
            React.createElement('span', null, children, ' '),
        },
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('ƯU ĐÃI CHATGPT PLUS JSON 5H'));
  assert.ok(jsonStr.includes('mua càng nhiều – nhận càng nhiều'));
  // Ensure markdown hashes are not rendered literally in output
  assert.ok(!jsonStr.includes('## ƯU ĐÃI'));
  // Ensure double asterisks are not rendered literally in output
  assert.ok(!jsonStr.includes('**mua càng nhiều'));
});

test('AnnouncementsListSkeleton renders pulsing rows with accessibility labels', () => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(AnnouncementsListSkeleton));
  });

  const root = renderer.root;
  const container = root.findByProps({ 'aria-busy': 'true' });
  assert.ok(container);
  assert.equal(container.props['aria-label'], 'Đang tải danh sách thông báo');
  assert.ok(container.props.className.includes('animate-pulse'));
});

test('AnnouncementInboxRow renders row with category, title, preview and unread indicator', () => {
  const dummyItem: AnnouncementDto = {
    id: 'ann-1',
    title: 'Ra mắt Ví PhoStore',
    body: '## NẠP TIỀN 24/7\nNạp tiền nhanh chóng qua VietQR **payOS** và thanh toán số dư ví tức thời.',
    kind: 'PROMOTION',
    placements: ['CENTER'],
    priority: 10,
    startsAt: '2026-11-22T00:00:00Z',
    endsAt: null,
    ctaLabel: 'Nạp ngay',
    ctaUrl: '/account/wallet',
    revision: 1,
    createdAt: '2026-11-22T00:00:00Z',
    publishedAt: '2026-11-22T00:00:00Z',
  };

  let clicked = false;
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(AnnouncementInboxRow, {
        item: dummyItem,
        isRead: false,
        onClick: () => {
          clicked = true;
        },
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('Ra mắt Ví PhoStore'));
  assert.ok(jsonStr.includes('Ưu đãi'));
  assert.ok(jsonStr.includes('NẠP TIỀN 24/7'));
  assert.ok(jsonStr.includes('payOS'));
  // Ensure markdown hashes are stripped in preview
  assert.ok(!jsonStr.includes('## NẠP TIỀN'));
  // Ensure double asterisks are stripped in preview
  assert.ok(!jsonStr.includes('**payOS**'));
  assert.ok(jsonStr.includes('Chưa xem'));

  const root = renderer.root;
  const button = root.findByProps({ role: 'button' });
  assert.ok(button);
  act(() => {
    button.props.onClick();
  });
  assert.equal(clicked, true);
});

test('AnnouncementDetailDrawer renders full markdown content and CTA button when open', () => {
  const dummyItem: AnnouncementDto = {
    id: 'ann-2',
    title: 'Thông báo nâng cấp hạ tầng',
    body: '### Chi tiết nâng cấp\nHệ thống sẽ tối ưu hóa tốc độ tải trang và đối soát ví.\n\n- Tốc độ tăng 50%\n- Độ tin cậy 99.9%',
    kind: 'INFO',
    placements: ['CENTER'],
    priority: 5,
    startsAt: '2026-11-22T00:00:00Z',
    endsAt: null,
    ctaLabel: 'Xem chi tiết',
    ctaUrl: 'https://phostore.shop/blog/upgrade',
    revision: 1,
    createdAt: '2026-11-22T00:00:00Z',
    publishedAt: '2026-11-22T00:00:00Z',
  };

  let markReadId = '';
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      React.createElement(AnnouncementDetailDrawer, {
        announcement: dummyItem,
        isOpen: true,
        onClose: () => {},
        isRead: false,
        onMarkRead: (id) => {
          markReadId = id;
        },
      }),
    );
  });

  const jsonStr = JSON.stringify(renderer.toJSON());
  assert.ok(jsonStr.includes('Thông báo nâng cấp hạ tầng'));
  assert.ok(jsonStr.includes('Thông tin'));
  assert.ok(jsonStr.includes('Chi tiết nâng cấp'));
  assert.ok(jsonStr.includes('Tốc độ tăng 50%'));
  assert.ok(jsonStr.includes('Xem chi tiết'));
  assert.equal(markReadId, 'ann-2');
});

