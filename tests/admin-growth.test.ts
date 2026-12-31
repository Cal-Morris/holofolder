import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directory, ukDate, type Account } from '../app/admin/growth';
const base: Account = {
  user_id: '1',
  email: 'one@example.invalid',
  joined: '2026-01-01',
  last_edit: null,
  edits: 0,
  days: 0,
  week: 0,
  plan: 'Free',
  binders: 0,
  allowance: 4,
  eligible: false,
  accepted: false,
  contacted: null,
  template: null,
  actions: {},
  library: [],
};
const busy = {
  ...base,
  email: 'two@example.invalid',
  edits: 123,
  week: 2,
  last_edit: '2026-09-09',
  binders: 4,
  library: [{ id: 'a', name: 'Blue album', kind: 'binder', slots: 12, placed: 3, wanted: 1 }],
};
const recent = {
  ...base,
  email: 'three@example.invalid',
  edits: 1,
  week: 1,
  joined: '2026-10-01',
  last_edit: '2026-10-02',
  eligible: true,
};
const rows = [base, busy, recent];
test('last edit is independent of edit volume and puts missing activity last', () => {
  assert.deepEqual(directory(rows, '', 'all', 'recent'), [recent, busy, base]);
  assert.equal(directory(rows, '', 'all', 'busy')[0], busy);
  assert.equal(directory(rows, '', 'all', 'new')[0], recent);
  assert.equal(ukDate(null), 'No recorded edits');
  assert.match(ukDate('2026-06-01T10:00:00Z'), /11:00/);
});
test('binder and email search respect selected audience and eligibility', () => {
  assert.deepEqual(directory(rows, ' BLUE ', 'week', 'recent'), [busy]);
  assert.deepEqual(directory(rows, 'one', 'week', 'recent'), []);
  assert.deepEqual(directory(rows, '', 'ready', 'recent'), [recent]);
  assert.deepEqual(directory([...rows, { ...busy, plan: 'Partner' }], '', 'limit', 'recent'), [busy]);
});
