import { test } from 'node:test';
import assert from 'node:assert/strict';
import { founderMessage } from '../app/admin/founder-message';
test('personal replies keep the founder’s words and service signature', () => {
  const mail = founderMessage('  An answer.\nSecond line. ', false);
  assert.ok(mail);
  assert.match(mail.text, /An answer.\nSecond line.\n\nCal/);
  assert.doesNotMatch(mail.text, /offer|token=|Premium/);
});
test('requested offer uses the offer subject and unsubscribe link', () => {
  const mail = founderMessage('Here are the terms.', true);
  assert.ok(mail);
  assert.match(mail.subject, /requested.*offer/);
  assert.match(mail.text, /unsubscribe\?token=$/);
});
test('invalid replies cannot be sent', () => {
  for (const value of [null, '  ', 'a'.repeat(3001)]) assert.equal(founderMessage(value, false), null);
});
