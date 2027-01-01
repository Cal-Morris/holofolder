import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeOffer, offerFor } from '../app/admin/offer';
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
  const form = new FormData();
  form.set('subject', message.subject);
  form.set('body', message.text);
  assert.doesNotMatch(composeOffer(form)?.text ?? '', /you opted in/i);
  assert.ok(composeOffer(form)?.text.endsWith('/feedback/unsubscribe?token='));
});

test('other plans get a blank offer, with a required manual message and fixed footer', () => {
  const offer = offerFor({ binders: 4, allowance: 4, plan: 'Premium or trial' });
  assert.equal(offer.text, '');
  const form = new FormData();
  form.set('subject', offer.subject);
  form.set('body', ' ');
  assert.equal(composeOffer(form), null);
  form.set('body', 'A personal offer');
  assert.match(composeOffer(form)?.text ?? '', /A personal offer\n\nCal at Holo Folder/);
  form.set('subject', 'Example\nBcc: example');
  assert.equal(composeOffer(form), null);
});
