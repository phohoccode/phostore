(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LoginPage from '../src/app/login/page';
import { LoginForm } from '../src/components/LoginForm';
import { AdminNotificationsProvider } from '../src/lib/notifications';

test('LoginForm: renders light dashboard theme with SumiStore brand logo and styling', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      AdminNotificationsProvider,
      null,
      React.createElement(LoginForm)
    )
  );

  // Background must match dashboard surface-bg (NOT dark slate-950)
  assert.match(html, /bg-surface-bg/);
  assert.doesNotMatch(html, /bg-slate-950/);

  // Card must be clean white container with shadow-elevated
  assert.match(html, /bg-white/);
  assert.match(html, /shadow-elevated/);
  assert.match(html, /border-slate-200/);

  // Brand header matching Dashboard sidebar
  assert.match(html, /SumiStore/);
  assert.match(html, /bg-brand-500/); // Brand logo S badge
  assert.match(html, /Hệ thống quản trị bán hàng/);
  assert.match(html, /Đăng nhập quản trị/);

  // Form controls with light theme styling
  assert.match(html, /id="email"/);
  assert.match(html, /id="password"/);
  assert.match(html, /Ghi nhớ phiên đăng nhập/);
  assert.match(html, /Đăng nhập hệ thống/);
  assert.match(html, /Phiên làm việc được bảo vệ/);

  // Inputs should not use dark slate-950 styling
  assert.doesNotMatch(html, /bg-slate-950\/70/);
});

test('LoginPage: renders Suspense fallback matching dashboard surface-bg and brand spinner', () => {
  const html = renderToStaticMarkup(React.createElement(LoginPage));
  assert.match(html, /bg-surface-bg/);
  assert.match(html, /border-brand-500/);
});
