#!/usr/bin/env node
/**
 * Xuất file PDF "Hình ảnh chụp minh họa nền tảng các thông tin chính sách"
 * theo đúng bố cục, trình tự Chương II (Điều 4 đến Điều 16) Nghị định 248/2026/NĐ-CP
 * để đính kèm vào "Phần 3. Dữ liệu hệ thống & Tài liệu đính kèm" trên Online.gov.vn.
 *
 * Cách chạy:
 *   node scripts/export-moit-policies-pdf.mjs
 *   node scripts/export-moit-policies-pdf.mjs --url https://phostore.shop --strict
 *   node scripts/export-moit-policies-pdf.mjs --url http://localhost:3000 --out docs/compliance/PhoStore_MinhHoa_ChinhSach_ND248_2026.pdf
 */

import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_BASE_URL = 'http://localhost:3000';
const DEFAULT_OUT_PDF = path.resolve(
  process.cwd(),
  'docs/compliance/PhoStore_MinhHoa_ChinhSach_ND248_2026.pdf',
);

const CAPTURE_TARGETS = [
  {
    key: '00-homepage',
    sectionLabel: 'Màn hình chính (Trang chủ)',
    title: 'Giao diện màn hình chính nền tảng PhoStore',
    route: '/',
    mode: 'viewport',
    note: 'Minh họa giao diện màn hình chính và đường dẫn công khai thông tin trên nền tảng.',
  },
  {
    key: '00b-footer',
    sectionLabel: 'Chân trang màn hình chính (Điều 17 khoản 1 điểm a)',
    title: 'Khu vực công bố Chính sách & Thông tin chủ quản tại màn hình chính',
    route: '/',
    mode: 'footer',
    note: 'Hiển thị đầy đủ, rõ ràng 12 liên kết chính sách theo đúng trình tự Điều 4 → Điều 16 và thông tin chủ quản nền tảng.',
  },
  {
    key: '00c-policies-index',
    sectionLabel: 'Trung tâm Chính sách công khai',
    title: 'Danh mục tổng hợp 12 nội dung công khai theo Chương II NĐ 248/2026/NĐ-CP',
    route: '/policies',
    mode: 'fullPage',
    note: 'Tổng hợp đầy đủ 12 chính sách công khai theo đúng bố cục, trình tự từ Điều 4 đến Điều 16 (không bao gồm livestream vì không phát sinh).',
  },
  {
    key: '01-dieu-4-owner',
    sectionLabel: 'Mục 1 • Điều 4 Nghị định 248/2026/NĐ-CP',
    title: 'Thông tin về chủ quản nền tảng thương mại điện tử',
    route: '/policies/owner',
    mode: 'fullPage',
  },
  {
    key: '02-dieu-5-privacy',
    sectionLabel: 'Mục 2 • Điều 5 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách bảo mật',
    route: '/policies/privacy',
    mode: 'fullPage',
  },
  {
    key: '03-dieu-6-terms',
    sectionLabel: 'Mục 3 • Điều 6 Nghị định 248/2026/NĐ-CP',
    title: 'Quyền và nghĩa vụ của các bên',
    route: '/policies/terms',
    mode: 'fullPage',
  },
  {
    key: '04-dieu-7-complaints',
    sectionLabel: 'Mục 4 • Điều 7 Nghị định 248/2026/NĐ-CP',
    title: 'Phương thức tiếp nhận và giải quyết phản ánh, yêu cầu, khiếu nại',
    route: '/support/complaints',
    mode: 'fullPage',
  },
  {
    key: '05-dieu-8-pricing',
    sectionLabel: 'Mục 5 • Điều 8 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách về giá',
    route: '/policies/pricing',
    mode: 'fullPage',
  },
  {
    key: '06-dieu-9-conditions',
    sectionLabel: 'Mục 6 • Điều 9 Nghị định 248/2026/NĐ-CP',
    title: 'Các điều kiện hoặc hạn chế trong việc cung cấp hàng hóa hoặc dịch vụ',
    route: '/policies/conditions',
    mode: 'fullPage',
  },
  {
    key: '07-dieu-10-payment',
    sectionLabel: 'Mục 7 • Điều 10 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách thanh toán',
    route: '/policies/payment',
    mode: 'fullPage',
  },
  {
    key: '08-dieu-11-display-priority',
    sectionLabel: 'Mục 8 • Điều 11 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách về ưu tiên hiển thị',
    route: '/policies/display-priority',
    mode: 'fullPage',
  },
  {
    key: '09-dieu-13-delivery',
    sectionLabel: 'Mục 9 • Điều 13 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách giao hàng',
    route: '/policies/delivery',
    mode: 'fullPage',
  },
  {
    key: '10-dieu-14-refund',
    sectionLabel: 'Mục 10 • Điều 14 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách về đổi trả hàng và hoàn tiền',
    route: '/policies/refund',
    mode: 'fullPage',
  },
  {
    key: '11-dieu-15-service-delivery',
    sectionLabel: 'Mục 11 • Điều 15 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách về phương thức cung cấp dịch vụ',
    route: '/policies/service-delivery',
    mode: 'fullPage',
  },
  {
    key: '12-dieu-16-service-termination',
    sectionLabel: 'Mục 12 • Điều 16 Nghị định 248/2026/NĐ-CP',
    title: 'Chính sách chấm dứt dịch vụ và hoàn tiền',
    route: '/policies/service-termination',
    mode: 'fullPage',
  },
];

function parseArgs(argv) {
  let baseUrl = DEFAULT_BASE_URL;
  let outPdf = DEFAULT_OUT_PDF;
  let strict = false;
  let policiesOnly = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) {
      baseUrl = argv[++i].replace(/\/+$/, '');
    } else if (arg === '--out' && argv[i + 1]) {
      outPdf = path.resolve(process.cwd(), argv[++i]);
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--policies-only') {
      policiesOnly = true;
    }
  }
  return { baseUrl, outPdf, strict, policiesOnly };
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildPrintDocumentHtml({ baseUrl, capturedAt, items }) {
  const tocRows = items
    .map(
      (item, idx) => `
      <tr>
        <td style="width:36px;text-align:center;color:#64748b;font-weight:600;">${idx + 1}</td>
        <td>
          <div style="font-weight:700;color:#0f172a;">${escapeHtml(item.sectionLabel)}</div>
          <div style="color:#334155;">${escapeHtml(item.title)}</div>
        </td>
        <td style="font-family:monospace;font-size:10px;color:#0369a1;word-break:break-all;">${escapeHtml(item.fullUrl)}</td>
      </tr>`,
    )
    .join('\n');

  const slidePages = items
    .map(
      (item, idx) => `
      <section class="capture-section">
        <div class="capture-header">
          <div class="capture-meta">
            <span class="badge">${idx + 1}/${items.length} • ${escapeHtml(item.sectionLabel)}</span>
            <span class="url">${escapeHtml(item.fullUrl)}</span>
          </div>
          <h2>${escapeHtml(item.title)}</h2>
          ${item.note ? `<p class="note">${escapeHtml(item.note)}</p>` : ''}
        </div>
        <div class="capture-frame">
          <img src="data:image/jpeg;base64,${item.imageBase64}" alt="${escapeHtml(item.title)}" />
        </div>
      </section>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Hình ảnh chụp minh họa chính sách nền tảng PhoStore (NĐ 248/2026/NĐ-CP)</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 12mm 14mm 12mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .cover {
      page-break-after: always;
      padding: 6px 0;
    }
    .cover-banner {
      border: 1px solid #cbd5e1;
      border-top: 4px solid #0284c7;
      padding: 18px 20px;
      background: #f8fafc;
      margin-bottom: 16px;
    }
    .cover-kicker {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #0369a1;
      margin-bottom: 6px;
    }
    .cover h1 {
      margin: 0 0 8px 0;
      font-size: 18px;
      line-height: 1.35;
      color: #0f172a;
    }
    .cover p {
      margin: 4px 0;
      font-size: 11px;
      line-height: 1.5;
      color: #475569;
    }
    table.toc {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
    }
    table.toc th, table.toc td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      vertical-align: top;
      text-align: left;
    }
    table.toc th {
      background: #f1f5f9;
      font-weight: 700;
      color: #1e293b;
      font-size: 10px;
      text-transform: uppercase;
    }
    .capture-section {
      page-break-before: always;
    }
    .capture-header {
      border: 1px solid #cbd5e1;
      border-left: 4px solid #0284c7;
      background: #f8fafc;
      padding: 10px 12px;
      margin-bottom: 10px;
      page-break-after: avoid;
    }
    .capture-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 4px;
      flex-wrap: wrap;
    }
    .badge {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      color: #0369a1;
      background: #e0f2fe;
      padding: 2px 6px;
    }
    .url {
      font-family: monospace;
      font-size: 9.5px;
      color: #475569;
      word-break: break-all;
    }
    .capture-header h2 {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.35;
      color: #0f172a;
    }
    .capture-header .note {
      margin: 4px 0 0 0;
      font-size: 10px;
      color: #475569;
    }
    .capture-frame {
      border: 1px solid #e2e8f0;
      padding: 4px;
      background: #ffffff;
    }
    .capture-frame img {
      display: block;
      width: 100%;
      height: auto;
    }
  </style>
</head>
<body>
  <section class="cover">
    <div class="cover-banner">
      <div class="cover-kicker">Hồ sơ thông báo nền tảng TMĐT kinh doanh trực tiếp • Mẫu số 01 Phụ lục II</div>
      <h1>HÌNH ẢNH CHỤP MINH HỌA CÁC THÔNG TIN, CHÍNH SÁCH CÔNG KHAI TRÊN NỀN TẢNG PHOSTORE</h1>
      <p><strong>Căn cứ:</strong> Luật Thương mại điện tử số 122/2025/QH15; Chương II (Điều 4 đến Điều 16) và điểm a Khoản 1 Điều 17 Nghị định số 248/2026/NĐ-CP ngày 30/6/2026 của Chính phủ.</p>
      <p><strong>Địa chỉ nền tảng chụp minh họa:</strong> ${escapeHtml(baseUrl)} &nbsp;|&nbsp; <strong>Thời điểm chụp:</strong> ${escapeHtml(capturedAt)}</p>
      <p><strong>Ghi chú:</strong> Các nội dung chính sách được sắp xếp đúng bố cục, trình tự Nghị định 248/2026/NĐ-CP (không bao gồm Điều 12 – Quy chế hoạt động livestream bán hàng do nền tảng không phát sinh hoạt động livestream).</p>
    </div>

    <table class="toc">
      <thead>
        <tr>
          <th style="width:36px;text-align:center;">STT</th>
          <th>Nội dung chụp minh họa</th>
          <th style="width:36%;">Đường liên kết công khai</th>
        </tr>
      </thead>
      <tbody>
        ${tocRows}
      </tbody>
    </table>
  </section>

  ${slidePages}
</body>
</html>`;
}

async function launchBrowser() {
  const attempts = [
    { label: 'Playwright Chromium', options: { headless: true } },
    { label: 'System Google Chrome', options: { headless: true, channel: 'chrome' } },
    { label: 'System Microsoft Edge', options: { headless: true, channel: 'msedge' } },
  ];

  let lastError;
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch(attempt.options);
      console.log(`[compliance-pdf] Browser: ${attempt.label}`);
      return browser;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

async function main() {
  const { baseUrl, outPdf, strict, policiesOnly } = parseArgs(process.argv.slice(2));
  console.log(`[compliance-pdf] Base URL: ${baseUrl}`);
  console.log(`[compliance-pdf] Output PDF: ${outPdf}`);
  if (strict) {
    console.log('[compliance-pdf] Strict mode ENABLED: will fail if placeholder legal fields are detected.');
  }

  const targets = policiesOnly
    ? CAPTURE_TARGETS.filter((t) => t.key !== '00-homepage').map((t) =>
        t.key === '00b-footer' ? { ...t, route: '/policies' } : t,
      )
    : CAPTURE_TARGETS;

  const browser = await launchBrowser();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1.5,
  });
  const page = await context.newPage();

  const capturedItems = [];
  const placeholderWarnings = new Set();
  let lastLoadedUrl = null;

  try {
    for (const target of targets) {
      const fullUrl = `${baseUrl}${target.route}`;
      console.log(`[compliance-pdf] Capturing ${target.key} -> ${fullUrl}`);

      if (lastLoadedUrl !== fullUrl) {
        const response = await page.goto(fullUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 45000,
        });

        if (!response || response.status() >= 400) {
          throw new Error(
            `HTTP ${response?.status() ?? 'NO_RESPONSE'} while loading ${fullUrl} (nếu chạy local không bật API backend, thêm cờ --policies-only hoặc chạy đủ stack).`,
          );
        }

        // Wait for footer to render and allow background fetches/fonts to settle without hanging on HMR/polling
        await page.locator('footer').first().waitFor({ state: 'visible', timeout: 20000 });
        await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(350);
        lastLoadedUrl = fullUrl;
      }

      // Hide any floating announcement modal if present so policy screenshots are unobstructed
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('[role="dialog"]')) {
          el.remove();
        }
      });

      // Check for unconfigured placeholder text on legal/owner pages
      const bodyText = await page.evaluate(() => document.body.innerText || '');
      if (
        bodyText.includes('NEXT_PUBLIC_SITE_') ||
        bodyText.includes('Mẫu xem trước') ||
        bodyText.includes('Đang cập nhật theo hồ sơ đăng ký')
      ) {
        placeholderWarnings.add(`${target.route}: phát hiện thông tin mẫu/chưa cấu hình NEXT_PUBLIC_SITE_*`);
      }

      let imageBuffer;
      if (target.mode === 'footer') {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(200);
        imageBuffer = await page.locator('footer').first().screenshot({ type: 'jpeg', quality: 88 });
      } else if (target.mode === 'viewport') {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(150);
        imageBuffer = await page.screenshot({ fullPage: false, type: 'jpeg', quality: 88 });
      } else {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(150);
        imageBuffer = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 88 });
      }

      capturedItems.push({
        ...target,
        fullUrl,
        imageBase64: imageBuffer.toString('base64'),
      });
    }

    if (placeholderWarnings.size > 0) {
      console.warn('\n[compliance-pdf] CẢNH BÁO THÔNG TIN CHỦ QUẢN:');
      for (const w of placeholderWarnings) {
        console.warn(`  - ${w}`);
      }
      if (strict) {
        throw new Error(
          'Chế độ --strict từ chối xuất PDF nộp Sở Công Thương khi vẫn còn thông tin mẫu/chưa cấu hình NEXT_PUBLIC_SITE_*. Hãy điền đủ thông tin Hộ kinh doanh thật trước khi chạy lại!',
        );
      }
    }

    const capturedAt = new Intl.DateTimeFormat('vi-VN', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(new Date());

    const html = buildPrintDocumentHtml({
      baseUrl,
      capturedAt,
      items: capturedItems,
    });

    const pdfPage = await context.newPage();
    await pdfPage.setContent(html, { waitUntil: 'load' });
    await fs.mkdir(path.dirname(outPdf), { recursive: true });
    await pdfPage.pdf({
      path: outPdf,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate:
        '<div style="width:100%;font-size:8px;color:#64748b;padding:0 12mm;display:flex;justify-content:space-between;"><span>PhoStore • Hồ sơ minh họa chính sách công khai theo Nghị định 248/2026/NĐ-CP</span><span>Trang <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
      margin: { top: '12mm', right: '12mm', bottom: '15mm', left: '12mm' },
    });

    const stat = await fs.stat(outPdf);
    console.log(
      `\n[compliance-pdf] Đã xuất PDF thành công: ${outPdf} (${(stat.size / (1024 * 1024)).toFixed(2)} MB, ${capturedItems.length} màn hình).`,
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[compliance-pdf] Lỗi:', err.message || err);
  process.exit(1);
});
