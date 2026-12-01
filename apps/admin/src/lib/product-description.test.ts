import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import {
  isStandardMarkdown,
  isSafeUrl,
  safeAnnouncementCtaUrl,
  normalizeProductDescription,
  cleanProductDescription,
} from './product-description';
import { ProductDescription } from '@/components/storefront/product-description';
import { ExpandableProductDescription } from '@/components/storefront/expandable-product-description';
import { ProductInfoAccordion } from '@/components/customer/ProductInfoAccordion';

test('isStandardMarkdown correctly detects Markdown vs plain text', () => {
  // Positive Markdown cases
  assert.equal(isStandardMarkdown('# Tiêu đề sản phẩm'), true);
  assert.equal(isStandardMarkdown('## Tiêu đề cấp 2'), true);
  assert.equal(isStandardMarkdown('Sản phẩm **chính hãng 100%**'), true);
  assert.equal(isStandardMarkdown('Tải tại [Google Drive](https://drive.google.com)'), true);
  assert.equal(isStandardMarkdown('```json\n{"token": "abc"}\n```'), true);
  assert.equal(isStandardMarkdown('> Lưu ý: Bảo hành 24h'), true);
  assert.equal(isStandardMarkdown('| Cột 1 | Cột 2 |\n|---|---|\n| A | B |'), true);
  assert.equal(isStandardMarkdown('- Tính năng 1\n- Tính năng 2'), true);

  // Negative Plain Text cases
  assert.equal(isStandardMarkdown(''), false);
  assert.equal(isStandardMarkdown(null), false);
  assert.equal(isStandardMarkdown(undefined), false);
  assert.equal(isStandardMarkdown('Sản phẩm bình thường không có cú pháp Markdown.'), false);
  assert.equal(
    isStandardMarkdown(
      '📦 CHATGPT PLUS\n\n• Loại: Plus\n• Định dạng: JSON\n\n1. Bước 1\n2. Bước 2\nhttps://google.com',
    ),
    false,
  );
  assert.equal(isStandardMarkdown('Cấu hình: RAM 8GB • SSD 256GB • Intel Core i5'), false);
});

test('isSafeUrl allows safe protocols and rejects dangerous ones', () => {
  // Safe protocols
  assert.equal(isSafeUrl('https://phostore.vn'), true);
  assert.equal(isSafeUrl('http://localhost:3000'), true);
  assert.equal(isSafeUrl('mailto:support@phostore.vn'), true);
  assert.equal(isSafeUrl('/products/chatgpt'), true);
  assert.equal(isSafeUrl('#warranty'), true);

  // Dangerous protocols & protocol-relative URLs
  assert.equal(isSafeUrl('//evil.example/phish'), false);
  assert.equal(isSafeUrl('https:evil.example'), false);
  assert.equal(isSafeUrl('javascript:alert(document.cookie)'), false);
  assert.equal(isSafeUrl('JavaScript:void(0)'), false);
  assert.equal(isSafeUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeUrl('vbscript:msgbox("hacked")'), false);
  assert.equal(isSafeUrl('file:///etc/passwd'), false);
  assert.equal(isSafeUrl(''), false);
  assert.equal(isSafeUrl(null), false);
  assert.equal(isSafeUrl(undefined), false);

  assert.equal(safeAnnouncementCtaUrl('/products?category=ai'), '/products?category=ai');
  assert.equal(safeAnnouncementCtaUrl('https://phostore.shop/blog/upgrade'), 'https://phostore.shop/blog/upgrade');
  assert.equal(safeAnnouncementCtaUrl('http://evil.example'), null);
  assert.equal(safeAnnouncementCtaUrl('//evil.example'), null);
  assert.equal(safeAnnouncementCtaUrl('javascript:alert(1)'), null);
  assert.equal(safeAnnouncementCtaUrl('data:text/html,<script>alert(1)</script>'), null);
});

test('normalizeProductDescription handles empty, null, undefined, and whitespace', () => {
  assert.equal(normalizeProductDescription(null), '');
  assert.equal(normalizeProductDescription(undefined), '');
  assert.equal(normalizeProductDescription(''), '');
  assert.equal(normalizeProductDescription('   \n  \t '), '');
});

test('normalizeProductDescription preserves standard Markdown as-is', () => {
  const mdInput = '## Hướng dẫn\n\n- Bước A\n- Bước B\n\nXem [tại đây](https://example.com)';
  assert.equal(normalizeProductDescription(mdInput), mdInput);

  const tableMd = '| Tên | Giá |\n|---|---|\n| ChatGPT | 25k |';
  assert.equal(normalizeProductDescription(tableMd), tableMd);

  const codeMd = '```json\n{\n  "key": "value"\n}\n```';
  assert.equal(normalizeProductDescription(codeMd), codeMd);
});

test('normalizeProductDescription converts bullets • only at start of line without breaking inline bullets', () => {
  const plainText = `Thông tin cấu hình:
• CPU: M2 8-Core
• RAM: 16GB
Chi tiết mở rộng: SSD 512GB • GPU 10-Core • Wi-Fi 6`;

  const normalized = normalizeProductDescription(plainText);

  // Bullets at line start converted to markdown list
  assert.match(normalized, /- CPU: M2 8-Core/);
  assert.match(normalized, /- RAM: 16GB/);

  // Bullet in the middle of text preserved intact
  assert.match(normalized, /SSD 512GB • GPU 10-Core • Wi-Fi 6/);
});

test('normalizeProductDescription preserves numbered lists, URLs, and Vietnamese diacritics', () => {
  const realSupplierText = `📦 CHATGPT PLUS – VERIFIED PHONE CODEX

📋 THÔNG TIN SẢN PHẨM
• Loại: ChatGPT Plus (Đã xác minh SĐT Codex)
• Định dạng: File JSON
• Quota 5 giờ: Thường còn trên 90% khi giao

⚠️ LƯU Ý QUAN TRỌNG
• Đây là file JSON, KHÔNG phải Email/Mật khẩu để đăng nhập ChatGPT trên website.

⚙️ HƯỚNG DẪN THÊM VÀO 9ROUTER
1. Mở 9Router.
2. Chọn Providers → OpenAI Codex → Bulk Add.
3. Dán nội dung JSON.
4. Nhấn Import All để hoàn tất.

🔗 Tải công cụ:
https://drive.google.com/drive/folders/1p3o7vA7DkX9EeXmDEuSpPXwZupUGzoua

✅ Vui lòng đọc kỹ thông tin và chính sách bảo hành trước khi mua.`;

  const normalized = normalizeProductDescription(realSupplierText);

  // Emoji preserved
  assert.match(normalized, /📦 CHATGPT PLUS – VERIFIED PHONE CODEX/);
  assert.match(normalized, /⚠️ LƯU Ý QUAN TRỌNG/);
  assert.match(normalized, /✅ Vui lòng đọc kỹ thông tin/);

  // Bullets converted
  assert.match(normalized, /- Loại: ChatGPT Plus \(Đã xác minh SĐT Codex\)/);

  // Numbered steps preserved
  assert.match(normalized, /1\. Mở 9Router\./);
  assert.match(normalized, /2\. Chọn Providers → OpenAI Codex → Bulk Add\./);
  assert.match(normalized, /3\. Dán nội dung JSON\./);
  assert.match(normalized, /4\. Nhấn Import All để hoàn tất\./);

  // Drive URL preserved intact
  assert.match(
    normalized,
    /https:\/\/drive\.google\.com\/drive\/folders\/1p3o7vA7DkX9EeXmDEuSpPXwZupUGzoua/,
  );

  // Titles are NOT blindly converted to # headings
  assert.equal(normalized.includes('# 📋 THÔNG TIN SẢN PHẨM'), false);
  assert.equal(normalized.includes('# ⚠️ LƯU Ý QUAN TRỌNG'), false);
});

test('ReactMarkdown with rehypeSanitize sanitizes malicious inputs', () => {
  const maliciousInput = `
# Chào mừng
[Click nhận quà](javascript:alert('xss'))
[Tải file](data:text/html,<script>alert('pwned')</script>)
<script>alert('injected')</script>
<img src="invalid-image" onerror="alert('hack')" />
<iframe src="https://evil.com"></iframe>
`;

  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(
      ReactMarkdown,
      {
        remarkPlugins: [remarkGfm],
        rehypePlugins: [rehypeSanitize],
      },
      maliciousInput,
    ),
  );

  // Script tags stripped completely
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('alert('), false);
  // Dangerous attributes removed
  assert.equal(html.includes('onerror='), false);
  // javascript: and data: links neutralized (no href attribute)
  assert.equal(html.includes('href="javascript:'), false);
  assert.equal(html.includes('href="data:'), false);
  // iframe stripped
  assert.equal(html.includes('<iframe'), false);
});

test('ProductDescription component renders empty state gracefully', () => {
  const emptyHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ProductDescription, { content: null }),
  );
  assert.match(emptyHtml, /Chưa có thông tin mô tả chi tiết cho sản phẩm này/);

  const customFallback = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ProductDescription, { content: '', fallbackText: 'Chưa có mô tả.' }),
  );
  assert.match(customFallback, /Chưa có mô tả\./);
});

test('ProductDescription renders rich GFM elements safely and cleanly', () => {
  const markdownContent = `
# Tổng quan sản phẩm
Tính năng **chính hãng**:
- [x] Đã kích hoạt
- [ ] Chưa cấu hình

| Tính năng | Hỗ trợ |
|---|---|
| Auto Update | Có |

Xem tài liệu tại [Hướng dẫn](https://docs.phostore.vn) hoặc liên hệ [Bảo mật](javascript:alert(1)).

\`\`\`json
{
  "status": "ready"
}
\`\`\`
`;

  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ProductDescription, { content: markdownContent }),
  );

  // Table structure with scroll container
  assert.match(html, /<table/);
  assert.match(html, /overflow-x-auto/);
  assert.match(html, /Auto Update/);

  // Code block with pre/code
  assert.match(html, /<pre/);
  assert.match(html, /status.*ready/);

  // Valid link has target="_blank" and rel="noopener noreferrer"
  assert.match(html, /href="https:\/\/docs\.phostore\.vn"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);

  // Dangerous javascript: link is defanged to text/span
  assert.equal(html.includes('href="javascript:'), false);
  assert.match(html, />Bảo mật</);
});

test('ProductDescription renders real API plain text accurately without card wrappers', () => {
  const realApiDescription = `📦 CHATGPT PLUS – VERIFIED PHONE CODEX

📋 THÔNG TIN SẢN PHẨM
• Loại: ChatGPT Plus (Đã xác minh SĐT Codex)
• Định dạng: File JSON
• Quota 5 giờ: Thường còn trên 90% khi giao

⚠️ LƯU Ý QUAN TRỌNG
• Đây là file JSON, KHÔNG phải Email/Mật khẩu để đăng nhập ChatGPT trên website.

💻 HƯỚNG DẪN DÙNG CODEX IDE APP (WINDOWS)

🔗 Tải công cụ:
https://drive.google.com/drive/folders/1p3o7vA7DkX9EeXmDEuSpPXwZupUGzoua

1. Tải và mở ứng dụng.
2. Chọn Thêm JSON.
3. Chọn file JSON đã nhận.
4. Nhấn Áp dụng để hoàn tất.`;

  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ProductDescription, { content: realApiDescription }),
  );

  // Bullets turned to <ul> <li>
  assert.match(html, /<ul/);
  assert.match(html, /<li[^>]*>Loại: ChatGPT Plus/);

  // Numbered list turned to <ol> <li>
  assert.match(html, /<ol/);
  assert.match(html, /<li[^>]*>Tải và mở ứng dụng\./);

  // Autolink Google Drive rendered with safe attributes
  assert.match(html, /href="https:\/\/drive\.google\.com\/drive\/folders\/1p3o7vA7DkX9EeXmDEuSpPXwZupUGzoua"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);

  // Vietnamese characters intact
  assert.match(html, /Đã xác minh SĐT Codex/);

  // No heavy card wrappers created around paragraphs
  assert.equal(html.includes('bg-card'), false);
  assert.equal(html.includes('shadow-lg'), false);
});

test('ProductInfoAccordion renders description, usageGuide, and warranty using ProductDescription', () => {
  const sampleOrder: any = {
    description: '# 📝 CHATGPT PLUS\n\n- **Loại:** ChatGPT Plus\n- **Định dạng:** JSON',
    usageGuide: '## ⚙️ Hướng dẫn\n\n1. Bước 1\n2. Bước 2',
    warranty: '> Bảo hành 2h',
  };

  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ProductInfoAccordion, { order: sampleOrder }),
  );

  // Verifies that Markdown is parsed into actual HTML tags instead of raw Markdown text
  assert.match(html, /<h1[^>]*>[\s\S]*?CHATGPT PLUS[\s\S]*?<\/h1>/);
  assert.match(html, /<strong>Loại:<\/strong> ChatGPT Plus/);
  assert.match(html, /<h2[^>]*>[\s\S]*?Hướng dẫn[\s\S]*?<\/h2>/);
  assert.match(html, /<ol[^>]*>[\s\S]*?Bước 1[\s\S]*?<\/ol>/);
  assert.match(html, /Chính sách bảo hành/);
});

test('cleanProductDescription normalizes linebreaks, trims, strips HTML, collapses extra empty lines and converts bullets', () => {
  // Empty or invalid input
  assert.equal(cleanProductDescription(''), '');
  assert.equal(cleanProductDescription(null), '');
  assert.equal(cleanProductDescription(undefined), '');
  assert.equal(cleanProductDescription('   \n\n   '), '');

  // HTML stripping & entity conversion
  const dirtyHtml = '<b># 📋 Hướng dẫn sử dụng &amp; Chính sách</b><br/><span>• Bản quyền chính hãng 100%</span>';
  assert.equal(
    cleanProductDescription(dirtyHtml),
    '# 📋 Hướng dẫn sử dụng & Chính sách\n- Bản quyền chính hãng 100%',
  );

  // Zero-width & invisible character removal
  const withZeroWidth = '# Tiêu đề\u200B\uFEFF\n- Mục 1\u00A0với khoảng trắng đặc biệt';
  assert.equal(
    cleanProductDescription(withZeroWidth),
    '# Tiêu đề\n- Mục 1 với khoảng trắng đặc biệt',
  );

  // Inconsistent bullets conversion (•, ●, ▪, ✓, *, +)
  const messyBullets = [
    '# Danh sách',
    '• Mục bullet tròn',
    '● Mục bullet đen',
    '▪ Mục bullet vuông',
    '✓ Mục checkmark',
    '* Mục dấu hoa thị',
    '+ Mục dấu cộng',
    '  • Mục thụt đầu dòng',
  ].join('\n');

  assert.equal(
    cleanProductDescription(messyBullets),
    [
      '# Danh sách',
      '- Mục bullet tròn',
      '- Mục bullet đen',
      '- Mục bullet vuông',
      '- Mục checkmark',
      '- Mục dấu hoa thị',
      '- Mục dấu cộng',
      '  - Mục thụt đầu dòng',
    ].join('\n'),
  );

  // Collapsing 3+ consecutive newlines & trailing line whitespace
  const excessiveSpacing = '# Header   \r\n\r\n\r\n\r\n- Item 1   \r\n\r\n\r\n- Item 2   \r\n\r\n';
  assert.equal(
    cleanProductDescription(excessiveSpacing),
    '# Header\n\n- Item 1\n\n- Item 2',
  );
});

test('ExpandableProductDescription omits toggle for short content and renders collapsed toggle for long content', () => {
  const shortHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExpandableProductDescription, {
      content: 'Mô tả ngắn gọn của sản phẩm chính hãng.',
    }),
  );
  assert.match(shortHtml, /Mô tả ngắn gọn của sản phẩm chính hãng/);
  assert.equal(shortHtml.includes('Xem thêm'), false);
  assert.equal(shortHtml.includes('max-height:320px'), false);

  const longLines = Array.from({ length: 14 }, (_, i) => `- Quyền lợi số ${i + 1}`).join('\n');
  const longHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ExpandableProductDescription, {
      content: longLines,
    }),
  );
  assert.match(longHtml, /max-height:320px/);
  assert.match(longHtml, /aria-expanded="false"/);
  assert.match(longHtml, />Xem thêm</);
});

test('MarkdownContent / ProductDescription strips external Markdown images and protocol-relative links', () => {
  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(ProductDescription, {
      content: '![tracker](https://tracker.invalid/px.png)\n\nXem [tại đây](//evil.example/login)',
    }),
  );
  assert.equal(html.includes('<img'), false);
  assert.equal(html.includes('href="//evil.example'), false);
  assert.match(html, />tại đây</);
});
