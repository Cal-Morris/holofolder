import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBundlePrice, parseShowSession, summarizeShowSession } from '@/lib/show-session';

test('a cheap final card cannot turn a £10 purchase into £10.01 on reload', () => {
  const parts = splitBundlePrice(10, [33.56, 33.56, 32.86, 0.02]);
  const purchases = parts.map((price, i) => ({
    id: String(i),
    cardId: 'a',
    cardName: 'A',
    currency: 'GBP',
    price,
    at: 1,
  }));
  const saved = parseShowSession(JSON.stringify({ startedAt: 1, purchases }), 2);
  assert.equal(saved.purchases.length, 4);
  assert.equal(summarizeShowSession(saved).spent, 10);
});

test('every allocation is nonnegative, stays within one minor unit of its share and conserves the paid total', () => {
  for (const currency of ['GBP', 'USD', 'EUR', 'JPY']) {
    const scale = currency === 'JPY' ? 1 : 100;
    for (const units of [1, 2, 7, 101, 999, 1000, 100023, 999999999999]) {
      for (const weights of [
        [33.56, 33.56, 32.86, 0.02],
        [0.02, 32.86, 33.56, 33.56],
        [1, 1, 1],
        Array.from({ length: 100 }, (_, i) => i + 1),
        [1, 0.01, 999999],
      ]) {
        const sum = weights.reduce((a, b) => a + b, 0);
        const parts = splitBundlePrice(units / scale, weights, currency);
        assert.equal(parts.length, weights.length);
        let allocated = 0;
        parts.forEach((part, i) => {
          const minor = Math.round(part * scale);
          assert.equal(part, minor / scale);
          assert.ok(minor >= 0 && Math.abs(minor - (units * weights[i]) / sum) <= 1);
          allocated += minor;
        });
        assert.equal(allocated, units);
      }
    }
  }
});

test('missing or unusable quotes split evenly across the entire bundle', () => {
  for (const missing of [0, null, -1, Number.NaN, Infinity]) {
    assert.deepEqual(splitBundlePrice(12, [1, missing, 99]), [4, 4, 4]);
  }
  assert.deepEqual(
    splitBundlePrice(2, [null, null, null], 'JPY').toSorted((a, b) => a - b),
    [0, 1, 1],
  );
  assert.deepEqual(splitBundlePrice(1, []), []);
});
