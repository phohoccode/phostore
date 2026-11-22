import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WalletTopupModal } from './wallet-topup-modal.js';

describe('WalletTopupModal', () => {
  it('returns null when isOpen is false', () => {
    const markup = renderToStaticMarkup(
      React.createElement(WalletTopupModal, {
        isOpen: false,
        onClose: () => {},
      }),
    );
    assert.equal(markup, '');
  });

  it('renders accessible dialog structure with backdrop when isOpen is true', () => {
    const markup = renderToStaticMarkup(
      React.createElement(WalletTopupModal, {
        isOpen: true,
        onClose: () => {},
      }),
    );

    // Verify dialog role, backdrop presentation, and title
    assert.match(markup, /role="dialog"/);
    assert.match(markup, /aria-modal="true"/);
    assert.match(markup, /animate-dialog-backdrop/);
    assert.match(markup, /animate-dialog-modal/);
    assert.match(markup, /Nạp tiền vào ví PhoStore/);
    assert.match(markup, /50\.000/);
    assert.match(markup, /100\.000/);
    assert.match(markup, /500\.000/);
  });
});
