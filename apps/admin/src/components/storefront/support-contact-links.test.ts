import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanExternalHttpUrl, getSupportSocialLinks } from '@/config/site-legal';
import { SupportContactLinks } from './support-contact-links';
import { SupplierBalanceNotice } from '@/components/checkout/supplier-balance-notice';
import { StorefrontFooter } from './storefront-footer';

test('cleanExternalHttpUrl allows http/https URLs and rejects unsafe schemes', () => {
  assert.equal(cleanExternalHttpUrl('https://facebook.com/phohoccode'), 'https://facebook.com/phohoccode');
  assert.equal(cleanExternalHttpUrl('  https://zalo.me/0901234567  '), 'https://zalo.me/0901234567');
  assert.equal(cleanExternalHttpUrl('javascript:alert(1)'), null);
  assert.equal(cleanExternalHttpUrl('data:text/html,hi'), null);
  assert.equal(cleanExternalHttpUrl('not a url'), null);
  assert.equal(cleanExternalHttpUrl(''), null);
});

test('getSupportSocialLinks reads Facebook, Zalo, and Telegram URLs from env variables', () => {
  const prev = {
    tg: process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL,
    fb: process.env.NEXT_PUBLIC_FACEBOOK_URL,
    zalo: process.env.NEXT_PUBLIC_ZALO_URL,
  };

  try {
    process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL = 'https://t.me/phohoccode_env';
    process.env.NEXT_PUBLIC_FACEBOOK_URL = 'https://facebook.com/phostore.page';
    process.env.NEXT_PUBLIC_ZALO_URL = 'https://zalo.me/0912345678';

    assert.deepEqual(getSupportSocialLinks(), {
      telegramUrl: 'https://t.me/phohoccode_env',
      facebookUrl: 'https://facebook.com/phostore.page',
      zaloUrl: 'https://zalo.me/0912345678',
    });

    process.env.NEXT_PUBLIC_FACEBOOK_URL = 'javascript:alert(1)';
    delete process.env.NEXT_PUBLIC_ZALO_URL;
    delete process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL;

    assert.deepEqual(getSupportSocialLinks(), {
      telegramUrl: 'https://t.me/phohoccode',
      facebookUrl: null,
      zaloUrl: null,
    });
  } finally {
    if (prev.tg === undefined) delete process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL;
    else process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL = prev.tg;
    if (prev.fb === undefined) delete process.env.NEXT_PUBLIC_FACEBOOK_URL;
    else process.env.NEXT_PUBLIC_FACEBOOK_URL = prev.fb;
    if (prev.zalo === undefined) delete process.env.NEXT_PUBLIC_ZALO_URL;
    else process.env.NEXT_PUBLIC_ZALO_URL = prev.zalo;
  }
});

test('SupportContactLinks, SupplierBalanceNotice modal, and StorefrontFooter render Facebook and Zalo icon links from env', () => {
  const prev = {
    fb: process.env.NEXT_PUBLIC_FACEBOOK_URL,
    zalo: process.env.NEXT_PUBLIC_ZALO_URL,
  };

  try {
    process.env.NEXT_PUBLIC_FACEBOOK_URL = 'https://fb.com/phostore.vn';
    process.env.NEXT_PUBLIC_ZALO_URL = 'https://zalo.me/84901234567';

    const linksHtml = renderToStaticMarkup(React.createElement(SupportContactLinks));
    assert.match(linksHtml, /flex-nowrap/);
    assert.match(linksHtml, /href="https:\/\/t\.me\/phohoccode"/);
    assert.match(linksHtml, /hidden sm:inline">Telegram</);
    assert.match(linksHtml, /href="https:\/\/fb\.com\/phostore\.vn"/);
    assert.match(linksHtml, /hidden sm:inline">Facebook</);
    assert.match(linksHtml, /aria-label="Liên hệ qua Facebook"/);
    assert.match(linksHtml, /href="https:\/\/zalo\.me\/84901234567"/);
    assert.match(linksHtml, /hidden sm:inline">Zalo</);
    assert.match(linksHtml, /aria-label="Liên hệ qua Zalo"/);

    const modalHtml = renderToStaticMarkup(
      React.createElement(SupplierBalanceNotice, {
        code: 'SUPPLIER_BALANCE_INSUFFICIENT',
        mode: 'modal',
        isOpen: true,
        onClose: () => {},
      }),
    );
    assert.match(modalHtml, />Telegram</);
    assert.match(modalHtml, />Facebook</);
    assert.match(modalHtml, />Zalo</);
    assert.match(modalHtml, /href="https:\/\/fb\.com\/phostore\.vn"/);
    assert.match(modalHtml, /href="https:\/\/zalo\.me\/84901234567"/);

    const footerHtml = renderToStaticMarkup(React.createElement(StorefrontFooter));
    assert.match(footerHtml, /href="https:\/\/fb\.com\/phostore\.vn"/);
    assert.match(footerHtml, /href="https:\/\/zalo\.me\/84901234567"/);
  } finally {
    if (prev.fb === undefined) delete process.env.NEXT_PUBLIC_FACEBOOK_URL;
    else process.env.NEXT_PUBLIC_FACEBOOK_URL = prev.fb;
    if (prev.zalo === undefined) delete process.env.NEXT_PUBLIC_ZALO_URL;
    else process.env.NEXT_PUBLIC_ZALO_URL = prev.zalo;
  }
});
