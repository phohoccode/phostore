import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { getSiteLegalConfig, isBctVerified } from './site-legal';
import { BctNoticeBadge } from '@/components/storefront/bct-notice-badge';

test('site-legal config defaults to safe unverified state for MoIT badge', () => {
  const config = getSiteLegalConfig();
  assert.equal(typeof config.brandName, 'string');
  assert.equal(config.brandName, 'PhoStore');
  assert.equal(typeof config.telegramSupportUrl, 'string');

  // By default, MoIT verification is false unless specifically verified by owner
  assert.equal(isBctVerified(config.bctVerification), false);
});

test('isBctVerified rejects unregistered or missing URLs', () => {
  assert.equal(
    isBctVerified({ isRegistered: false, verificationUrl: 'http://online.gov.vn/detail', badgeType: 'thong-bao' }),
    false,
  );
  assert.equal(
    isBctVerified({ isRegistered: true, verificationUrl: null, badgeType: 'thong-bao' }),
    false,
  );
  assert.equal(
    isBctVerified({ isRegistered: true, verificationUrl: '', badgeType: 'thong-bao' }),
    false,
  );
});

test('isBctVerified rejects spoofed or non-MoIT domains', () => {
  assert.equal(
    isBctVerified({ isRegistered: true, verificationUrl: 'https://fake-online-gov.vn/seal', badgeType: 'thong-bao' }),
    false,
  );
  assert.equal(
    isBctVerified({ isRegistered: true, verificationUrl: 'https://example.com/bct', badgeType: 'thong-bao' }),
    false,
  );
  assert.equal(
    isBctVerified({ isRegistered: true, verificationUrl: 'javascript:alert(1)', badgeType: 'thong-bao' }),
    false,
  );
});

test('isBctVerified accepts official online.gov.vn URLs', () => {
  assert.equal(
    isBctVerified({
      isRegistered: true,
      verificationUrl: 'http://online.gov.vn/Home/WebDetails/12345',
      badgeType: 'thong-bao',
    }),
    true,
  );
  assert.equal(
    isBctVerified({
      isRegistered: true,
      verificationUrl: 'https://online.gov.vn/Home/WebDetails/12345',
      badgeType: 'thong-bao',
    }),
    true,
  );
  assert.equal(
    isBctVerified({
      isRegistered: true,
      verificationUrl: 'http://subdomain.online.gov.vn/record',
      badgeType: 'thong-bao',
    }),
    true,
  );
});

test('BctNoticeBadge renders null when unverified', () => {
  // Unverified config
  const htmlUnverified = ReactDOMServer.renderToStaticMarkup(
    React.createElement(BctNoticeBadge, {
      config: { isRegistered: false, verificationUrl: null, badgeType: 'thong-bao' },
    }),
  );
  assert.equal(htmlUnverified, '');

  // Spoofed URL
  const htmlSpoofed = ReactDOMServer.renderToStaticMarkup(
    React.createElement(BctNoticeBadge, {
      config: { isRegistered: true, verificationUrl: 'https://fakemoit.com', badgeType: 'thong-bao' },
    }),
  );
  assert.equal(htmlSpoofed, '');
});

test('BctNoticeBadge renders official badge when properly verified', () => {
  const htmlVerified = ReactDOMServer.renderToStaticMarkup(
    React.createElement(BctNoticeBadge, {
      config: {
        isRegistered: true,
        verificationUrl: 'http://online.gov.vn/Home/WebDetails/99999',
        badgeType: 'thong-bao',
      },
    }),
  );
  assert.ok(htmlVerified.includes('href="http://online.gov.vn/Home/WebDetails/99999"'));
  assert.ok(htmlVerified.includes('ĐÃ THÔNG BÁO'));
  assert.ok(htmlVerified.includes('rel="noopener noreferrer"'));
});
