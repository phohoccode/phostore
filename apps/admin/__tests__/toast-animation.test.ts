(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Toast, AdminToaster } from '../src/lib/notifications';
import type { Notification } from '../src/lib/notification-store';

// ---------------------------------------------------------------------------
// 1. Toast component slide-in animation class & data-toast verification
// ---------------------------------------------------------------------------
test('Toast: renders with animate-toast-slide-in and correct styling across all kinds', () => {
  const kinds: Array<Notification['kind']> = ['success', 'error', 'warning', 'info'];

  for (const kind of kinds) {
    const item: Notification = {
      id: `toast-${kind}`,
      kind,
      title: `Tiêu đề ${kind}`,
      description: `Mô tả chi tiết ${kind}`,
    };

    const html = renderToStaticMarkup(React.createElement(Toast, { item }));

    // Must include the slide-in animation class
    assert.match(html, /animate-toast-slide-in/, `Toast (${kind}) must have animate-toast-slide-in class`);
    // Must maintain data-toast attribute for styling and QA harness
    assert.match(html, new RegExp(`data-toast="${kind}"`), `Toast (${kind}) must have data-toast="${kind}"`);
    // Must include title and description
    assert.match(html, new RegExp(`Tiêu đề ${kind}`), `Toast (${kind}) must contain title`);
    assert.match(html, new RegExp(`Mô tả chi tiết ${kind}`), `Toast (${kind}) must contain description`);
    // Must include close button
    assert.match(html, /aria-label="Đóng thông báo"/, `Toast (${kind}) must have accessible close button`);
  }
});

// ---------------------------------------------------------------------------
// 2. Toast pending state verification
// ---------------------------------------------------------------------------
test('Toast: renders pending state with loader spinner, data-pending and animate-toast-slide-in', () => {
  const item: Notification = {
    id: 'toast-pending-1',
    kind: 'info',
    title: 'Đang đồng bộ',
    description: 'Vui lòng chờ...',
    pending: true,
  };

  const html = renderToStaticMarkup(React.createElement(Toast, { item }));

  assert.match(html, /animate-toast-slide-in/, 'Pending toast must have animate-toast-slide-in class');
  assert.match(html, /data-pending="true"/, 'Pending toast must have data-pending="true"');
  assert.match(html, /animate-spin/, 'Pending toast must have spinning loader');
});

// ---------------------------------------------------------------------------
// 3. AdminToaster container accessibility & structure
// ---------------------------------------------------------------------------
test('AdminToaster: renders semantic live regions with top-right fixed positioning', () => {
  const html = renderToStaticMarkup(React.createElement(AdminToaster));

  assert.match(html, /aria-label="Thông báo thao tác"/, 'AdminToaster must have accessible section label');
  assert.match(html, /aria-live="polite"/, 'AdminToaster must have polite live region for regular notifications');
  assert.match(html, /aria-live="assertive"/, 'AdminToaster must have assertive live region for errors');
  assert.match(html, /sm:right-4 sm:top-4 sm:w-96/, 'AdminToaster must have standard right-aligned desktop positioning');
});

// ---------------------------------------------------------------------------
// 4. CSS Keyframe and Reduced Motion rules in globals.css
// ---------------------------------------------------------------------------
test('globals.css: defines toastSlideInRight keyframes, utility classes and reduced-motion support', () => {
  const globalsCssPath = path.resolve(__dirname, '../src/app/globals.css');
  const cssContent = fs.readFileSync(globalsCssPath, 'utf8');

  // Must define toastSlideInRight keyframe
  assert.match(
    cssContent,
    /@keyframes\s+toastSlideInRight\s*\{[\s\S]*?transform:\s*translateX\(100%\)[\s\S]*?transform:\s*translateX\(0\)/,
    'globals.css must define @keyframes toastSlideInRight animating from translateX(100%) to translateX(0)',
  );

  // Must define .animate-toast-slide-in with cubic-bezier easing and will-change
  assert.match(
    cssContent,
    /\.animate-toast-slide-in\s*\{[\s\S]*?animation:\s*toastSlideInRight\s+280ms\s+cubic-bezier\(0\.16,\s*1,\s*0\.3,\s*1\)\s+forwards;[\s\S]*?will-change:\s*transform,\s*opacity;/,
    'globals.css must define .animate-toast-slide-in with 280ms cubic-bezier curve and will-change',
  );

  // Must define .animate-toast-slide-right alias
  assert.match(
    cssContent,
    /\.animate-toast-slide-right\s*\{[\s\S]*?animation:\s*toastSlideInRight/,
    'globals.css must define .animate-toast-slide-right alias',
  );

  // Must support prefers-reduced-motion
  assert.match(
    cssContent,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.animate-toast-slide-in[\s\S]*?transform:\s*none\s*!important/,
    'prefers-reduced-motion must disable transform on .animate-toast-slide-in',
  );
});

