import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { VuaviaSalesApproval } from '@sumistore/contracts';
import { LiveAdminDataProvider } from './admin-data-provider';
import { VuaviaSalesApprovalDialog } from '../components/VuaviaSalesApprovalDialog';

test('Vuavia browser provider forwards approval and disable with CSRF and no supplier credentials', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; body: unknown; headers: Headers }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      body: JSON.parse(String(init?.body)),
      headers: new Headers(init?.headers),
    });
    return Response.json({ data: { supplierId: 'vuavia', enabled: true } });
  };
  try {
    const provider = new LiveAdminDataProvider('test-csrf');
    const approval: VuaviaSalesApproval = {
      currency: 'VND',
      confirmedNonIdempotentPurchase: true,
      verificationReference: 'Supplier ticket TEST-VND',
    };
    await provider.setSupplierSalesEnabled('vuavia', true, undefined, approval);
    await provider.setSupplierSalesEnabled('vuavia', false);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0]!.body, { action: 'enable', approval });
    assert.deepEqual(calls[1]!.body, { action: 'disable' });
    for (const call of calls) {
      assert.equal(call.url, '/api/admin/catalog/suppliers/vuavia/sales');
      assert.equal(call.headers.get('x-csrf-token'), 'test-csrf');
      assert.equal(call.headers.has('X-Api-Key'), false);
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('Vuavia approval requires both attestations and evidence; busy form cannot submit twice', async () => {
  // tsx runs existing JSX-preserve shared primitives with the classic transform.
  const previousReact = (globalThis as { React?: typeof React }).React;
  (globalThis as { React?: typeof React }).React = React;
  let renderer!: ReactTestRenderer;
  const submitted: VuaviaSalesApproval[] = [];
  const props = {
    busy: false,
    onClose: () => undefined,
    onApprove: async (approval: VuaviaSalesApproval) => {
      submitted.push(approval);
    },
  };
  act(() => {
    renderer = create(React.createElement(VuaviaSalesApprovalDialog, props));
  });
  try {
    const submit = () => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} });
    act(submit);
    assert.equal(submitted.length, 0);
    const checkboxes = renderer.root.findAllByProps({ type: 'checkbox' });
    act(() => {
      checkboxes[0]!.props.onChange({ target: { checked: true } });
      checkboxes[1]!.props.onChange({ target: { checked: true } });
    });
    act(submit);
    assert.equal(submitted.length, 0);
    act(() =>
      renderer.root
        .findByType('textarea')
        .props.onChange({ target: { value: '  Supplier ticket TEST-VND  ' } }),
    );
    act(submit);
    assert.deepEqual(submitted, [
      {
        currency: 'VND',
        confirmedNonIdempotentPurchase: true,
        verificationReference: 'Supplier ticket TEST-VND',
      },
    ]);
    act(() =>
      renderer.update(React.createElement(VuaviaSalesApprovalDialog, { ...props, busy: true })),
    );
    act(submit);
    assert.equal(submitted.length, 1);
    assert.equal(renderer.root.findByProps({ type: 'submit' }).props.disabled, true);
    act(() =>
      renderer.update(
        React.createElement(VuaviaSalesApprovalDialog, {
          ...props,
          busy: false,
          error: 'Worker chưa sẵn sàng',
        }),
      ),
    );
    assert.equal(
      renderer.root.findByProps({ role: 'alert' }).children.join(''),
      'Worker chưa sẵn sàng',
    );
  } finally {
    act(() => renderer.unmount());
    if (previousReact === undefined) delete (globalThis as { React?: typeof React }).React;
    else (globalThis as { React?: typeof React }).React = previousReact;
  }
});
