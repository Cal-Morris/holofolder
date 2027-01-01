import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftLink, templates } from '../app/admin/mail-draft';
test('Mail receives the example subject, Unicode, ampersand and paragraph breaks', () => {
  const draft = templates.find((t) => t.label === 'New Year feedback')!;
  const url = new URL(draftLink('cal+test@example.invalid', draft)!);
  assert.equal(url.pathname, 'cal%2Btest@example.invalid');
  assert.equal(url.searchParams.get('subject'), 'Holo Folder feedback');
  assert.equal(url.searchParams.get('body')?.replaceAll('\r\n', '\n'), draft.body);
  assert.match(draft.body, /Happy new year!/);
});
test('edits stay inside subject and body', () => {
  const uri = draftLink('test@example.invalid', {
    subject: 'A & B? #1',
    body: 'Hi\n&bcc=someone@example.invalid + 50%',
  })!;
  const query = new URL(uri).searchParams;
  assert.deepEqual([...query.keys()], ['subject', 'body']);
  assert.equal(query.get('subject'), 'A & B? #1');
  assert.equal(query.get('body'), 'Hi\r\n&bcc=someone@example.invalid + 50%');
});
test('rejects extra recipients and header breaks', () => {
  assert.equal(draftLink('a@example.invalid,b@example.invalid', templates[0]), null);
  assert.equal(draftLink('a@example.invalid', { subject: 'Hi\nBcc: other', body: '' }), null);
});
