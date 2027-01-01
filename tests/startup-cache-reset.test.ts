import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimStartupRetry } from '../lib/startup-cache-reset';

test('a startup retry writes only the per-tab guard and survives a reload', () => {
  const values = new Map<string, string>();
  const storage = () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  });
  assert.equal(claimStartupRetry(storage), true);
  assert.equal(claimStartupRetry(storage), false);
  assert.deepEqual([...values], [['holofolder-startup-reset-v2', '1']]);
});

test('blocked, full or non-persistent session storage cannot cause reload loops', () => {
  const blocked = () => {
    throw new Error('Storage denied');
  };
  assert.equal(claimStartupRetry(blocked), false);
  assert.equal(
    claimStartupRetry(() => ({ getItem: () => null, setItem: blocked })),
    false,
  );
  assert.equal(
    claimStartupRetry(() => ({ getItem: () => null, setItem: () => {} })),
    false,
  );
});
