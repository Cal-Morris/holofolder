import assert from 'node:assert/strict';
import { test } from 'node:test';
import { binderShortcut, parseBinderPage } from '../lib/binder-keyboard';

test('page entry accepts only whole, in-range decimal pages', () => {
  for (const bad of ['', ' ', '0', '-1', '+3', '2.9', '2.0', '1e2', '7x', '101', '0x10']) {
    assert.equal(parseBinderPage(bad, 100), null, bad);
  }
  assert.equal(parseBinderPage(' 003 ', 100), 3);
  assert.equal(parseBinderPage('100', 100), 100);
});

test('binder shortcuts respect overlays, composition, prior handling and history modifiers', () => {
  const key = (value: string, flags: Partial<KeyboardEvent> = {}, blocked = false) =>
    binderShortcut({ key: value, target: null, ...flags } as KeyboardEvent, blocked);
  assert.equal(key('ArrowLeft'), 'previous-page');
  assert.equal(key('ArrowRight'), 'next-page');
  assert.equal(key('n'), 'next-needed');
  assert.equal(key('N', { shiftKey: true }), 'previous-needed');
  assert.equal(key('ArrowRight', { shiftKey: true }), null);
  for (const name of ['ArrowLeft', 'ArrowRight', 'n', 'N']) {
    assert.equal(key(name, {}, true), null);
    for (const flag of ['metaKey', 'ctrlKey', 'altKey', 'isComposing', 'defaultPrevented'])
      assert.equal(key(name, { [flag]: true }), null);
  }
});
