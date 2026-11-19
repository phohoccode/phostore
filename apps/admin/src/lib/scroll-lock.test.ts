import assert from 'node:assert/strict';
import test from 'node:test';
import { lockBodyScroll } from './scroll-lock';

type FakeDocument = {
  body: { style: { overflow: string } };
  documentElement: { style: { overflow: string } };
};

function installDocument(fakeDocument: FakeDocument): PropertyDescriptor | undefined {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: fakeDocument,
  });
  return previous;
}

function restoreDocument(previous: PropertyDescriptor | undefined): void {
  if (previous) {
    Object.defineProperty(globalThis, 'document', previous);
  } else {
    Reflect.deleteProperty(globalThis, 'document');
  }
}

test('scroll lock hides both viewport scroll containers and restores them after nested locks', () => {
  const fakeDocument: FakeDocument = {
    body: { style: { overflow: 'auto' } },
    documentElement: { style: { overflow: 'scroll' } },
  };
  const previousDocument = installDocument(fakeDocument);

  try {
    const releaseOuter = lockBodyScroll();
    assert.equal(fakeDocument.body.style.overflow, 'hidden');
    assert.equal(fakeDocument.documentElement.style.overflow, 'hidden');

    const releaseInner = lockBodyScroll();
    releaseOuter();
    assert.equal(fakeDocument.body.style.overflow, 'hidden');
    assert.equal(fakeDocument.documentElement.style.overflow, 'hidden');

    releaseInner();
    assert.equal(fakeDocument.body.style.overflow, 'auto');
    assert.equal(fakeDocument.documentElement.style.overflow, 'scroll');

    // Releasing the same lock twice must not underflow the shared lock count.
    releaseInner();
    assert.equal(fakeDocument.body.style.overflow, 'auto');
    assert.equal(fakeDocument.documentElement.style.overflow, 'scroll');
  } finally {
    restoreDocument(previousDocument);
  }
});
