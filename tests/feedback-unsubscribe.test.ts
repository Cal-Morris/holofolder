import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET, POST } from '@/app/feedback/unsubscribe/route';

test('mail scanners see a confirmation with no scripts or echoed token, malformed requests stop before the database', async () => {
  const token = '00000000-0000-4000-8000-000000000001';
  const url = 'https://holofolder.com/app/feedback/unsubscribe';
  const response = GET(new Request(url + '?token=' + token));
  const html = await response.text();
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.match(html, /<form method="post">/);
  assert.ok(!html.includes(token) && !html.includes('<script'));
  assert.equal(GET(new Request(url)).status, 400);
  assert.equal((await POST(new Request(url + '?token=invalid', { method: 'POST' }))).status, 400);
});
