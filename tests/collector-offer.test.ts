import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offerFor } from '../app/admin/offer';
test('binder offer respects the configured cap and preserves existing binders', () => {
  for (const binders of [4, 5]) {
    const message = offerFor({ binders, allowance: 4 });
    assert.equal(message.kind, 'binders');
    assert.match(message.text, /everything you’ve saved stays yours/);
  }
});
test('returning collectors below the cap get a comparison and opt out', () => {
  const message = offerFor({ binders: 2, allowance: 5 });
  assert.equal(message.kind, 'insights');
  assert.match(message.text, /2 of 5/);
  assert.match(message.text, /renew automatically/);
  assert.ok(message.text.endsWith('/feedback/unsubscribe?token='));
});
