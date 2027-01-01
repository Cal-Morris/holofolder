import test from 'node:test';
import { createMemoryStore } from '../lib/offline-store/kv';
import assert from 'node:assert/strict';
import {
  fromShowPurchaseRow,
  queueShowPurchaseAdds,
  queueShowPurchaseRemovals,
  reconcileShowSession,
  showSyncWindowStart,
  syncShowPurchases,
  toShowPurchaseRow,
  type ShowPurchaseOp,
  type ShowPurchaseRemote,
  type ShowPurchaseRow,
  type ShowPurchaseStore,
  type ShowRecord,
  changeShowRecord,
  showPurchaseStore,
} from '../lib/show-purchase-sync';
import {
  SHOW_SESSION_MAX_AGE_MS,
  addShowPurchase,
  clearedShowSession,
  emptyShowSession,
  parseShowSession,
  type ShowPurchase,
  type ShowSession,
} from '../lib/show-session';

const OWNER = '00000000-0000-4000-8000-00000000000a';
const NOW = Date.parse('2026-10-24T12:00:00Z');
const purchase = (id: string, minutesAgo: number, price = 5): ShowPurchase => ({
  id,
  cardId: 'sv03.5-006',
  cardName: 'Charizard ex',
  language: 'en',
  finish: 'holo',
  price,
  marketPrice: 10,
  currency: 'GBP',
  at: NOW - minutesAgo * 60_000,
});

/** An account table with the real unique key: (owner_user_id, client_id), inserts ignore duplicates. */
class FakeAccount implements ShowPurchaseRemote {
  rows = new Map<string, ShowPurchaseRow>();
  inserts = 0;
  failNext = false;
  async insert(rows: ShowPurchaseRow[]) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('offline');
    }
    this.inserts += 1;
    for (const row of rows) if (!this.rows.has(row.client_id)) this.rows.set(row.client_id, row);
  }
  async remove(ids: string[]) {
    for (const id of ids) this.rows.delete(id);
  }
  async listSince(sinceIso: string) {
    return [...this.rows.values()].filter((row) => row.bought_at >= sinceIso);
  }
}

class MemoryStore implements ShowPurchaseStore {
  constructor(
    public session: ShowSession = emptyShowSession(NOW),
    public queue: ShowPurchaseOp[] = [],
  ) {}
  readonly key = 'test';
  readonly ownerUserId = OWNER;
  async read() {
    return { session: this.session, queue: this.queue };
  }
  async update(_now: number, change: (record: ShowRecord) => ShowRecord) {
    const next = change(await this.read());
    this.session = next.session;
    this.queue = next.queue;
  }
}

const log = (store: MemoryStore, ...purchases: ShowPurchase[]) => {
  for (const entry of purchases) store.session = addShowPurchase(store.session, entry, NOW);
  store.queue = queueShowPurchaseAdds(store.queue, purchases);
};

test('an undo always records a delete because a queued purchase may already be on the server', () => {
  let queue = queueShowPurchaseAdds([], [purchase('a', 5), purchase('b', 4)]);
  queue = queueShowPurchaseRemovals(queue, ['a']);
  assert.deepEqual(
    queue.map((op) => (op.op === 'add' ? `add:${op.purchase.id}` : `remove:${op.id}`)),
    ['add:b', 'remove:a'],
  );
  queue = queueShowPurchaseRemovals([], ['c']);
  assert.deepEqual(queue, [{ op: 'remove', id: 'c' }]);
});

test('purchases round-trip through account rows', () => {
  const entry = { ...purchase('a', 3), bundleId: 'bundle-1' };
  const row = toShowPurchaseRow(entry, OWNER);
  assert.equal(row.owner_user_id, OWNER);
  assert.equal(row.client_id, 'a');
  assert.equal(row.bought_at, new Date(entry.at).toISOString());
  // PostgREST may send numeric columns as strings.
  assert.deepEqual(fromShowPurchaseRow({ ...row, price: '5.00', market_price: '10' }), entry);
  assert.equal(fromShowPurchaseRow({ ...row, price: -1 }), null);
  assert.equal(fromShowPurchaseRow({ ...row, bought_at: 'not a date' }), null);
});

test("offline purchases are queued and sent once; retries and a second device don't duplicate", async () => {
  const account = new FakeAccount();
  const phone = new MemoryStore();
  log(phone, purchase('a', 10, 8), purchase('b', 5, 3));

  account.failNext = true;
  await assert.rejects(syncShowPurchases({ remote: account, store: phone, now: NOW }));
  assert.equal(phone.queue.length, 2, 'a failed push keeps the queue');
  assert.equal(phone.session.purchases.length, 2, 'and the tally');

  const result = await syncShowPurchases({ remote: account, store: phone, now: NOW });
  assert.deepEqual({ pushed: result.pushed, pulled: result.pulled }, { pushed: 2, pulled: 2 });
  assert.equal(phone.queue.length, 0);
  assert.equal(account.rows.size, 2);

  // The same ops sent again (a lost response, another tab) change nothing.
  await account.insert([toShowPurchaseRow(purchase('a', 10, 8), OWNER)]);
  await syncShowPurchases({ remote: account, store: phone, now: NOW });
  assert.equal(account.rows.size, 2);
  assert.deepEqual(
    phone.session.purchases.map((entry) => entry.id),
    ['a', 'b'],
  );
});

test("a reinstalled app or a partner's device gets the show's purchases from the account", async () => {
  const account = new FakeAccount();
  const phone = new MemoryStore();
  log(phone, purchase('a', 30, 8));
  await syncShowPurchases({ remote: account, store: phone, now: NOW });

  const partner = new MemoryStore();
  log(partner, purchase('p', 2, 4));
  await syncShowPurchases({ remote: account, store: partner, now: NOW });
  assert.deepEqual(
    partner.session.purchases.map((entry) => entry.id),
    ['a', 'p'],
  );
  assert.equal(partner.session.startedAt, NOW - 30 * 60_000, 'the show started with the first purchase');

  const fresh = new MemoryStore();
  await syncShowPurchases({ remote: account, store: fresh, now: NOW });
  assert.deepEqual(
    fresh.session.purchases.map((entry) => entry.id),
    ['a', 'p'],
  );

  // Undo on the partner's phone reaches the account, then this phone.
  partner.queue = queueShowPurchaseRemovals(partner.queue, ['p']);
  await syncShowPurchases({ remote: account, store: partner, now: NOW });
  await syncShowPurchases({ remote: account, store: phone, now: NOW });
  assert.deepEqual(
    phone.session.purchases.map((entry) => entry.id),
    ['a'],
  );
});

test('old shows and cleared tallies stay out', async () => {
  const account = new FakeAccount();
  await account.insert([
    toShowPurchaseRow(purchase('last-show', 60 * 24), OWNER),
    toShowPurchaseRow(purchase('today', 60), OWNER),
  ]);
  const fresh = new MemoryStore();
  await syncShowPurchases({ remote: account, store: fresh, now: NOW });
  assert.deepEqual(
    fresh.session.purchases.map((entry) => entry.id),
    ['today'],
  );

  const cleared = new MemoryStore(clearedShowSession(NOW - 30 * 60_000));
  await syncShowPurchases({ remote: account, store: cleared, now: NOW });
  assert.deepEqual(cleared.session.purchases, []);
  assert.equal(showSyncWindowStart(cleared.session, NOW), NOW - 30 * 60_000);

  // A session that ran out is treated as cleared when it expired.
  const expired = parseShowSession(
    JSON.stringify({ startedAt: NOW - SHOW_SESSION_MAX_AGE_MS - 1000, purchases: [purchase('x', 60 * 19)] }),
    NOW,
  );
  assert.equal(expired.clearedAt, NOW - 1000);
  assert.deepEqual(expired.purchases, []);
});

test('reconcile keeps unsent purchases and leaves out ones being removed', () => {
  const session = {
    startedAt: NOW - 600_000,
    purchases: [purchase('synced-gone', 9), purchase('unsent', 3), purchase('removing', 2)],
  };
  const queue: ShowPurchaseOp[] = [
    { op: 'add', purchase: purchase('unsent', 3) },
    { op: 'remove', id: 'removing' },
  ];
  const next = reconcileShowSession(
    session,
    [purchase('remote', 6), purchase('removing', 2)],
    queue,
    NOW - SHOW_SESSION_MAX_AGE_MS,
  );
  assert.deepEqual(
    next.purchases.map((entry) => entry.id),
    ['remote', 'unsent'],
  );
});

test("a purchase sent in this sync isn't dropped if the read doesn't show it yet", async () => {
  const lagging = new FakeAccount();
  lagging.listSince = async () => [];
  const phone = new MemoryStore();
  log(phone, purchase('a', 1, 8));
  await syncShowPurchases({ remote: lagging, store: phone, now: NOW });
  assert.deepEqual(
    phone.session.purchases.map((entry) => entry.id),
    ['a'],
  );
});

test('account and owner changes isolate both saved and waiting purchases, including late replies', async () => {
  const db = createMemoryStore({
    'binderdex:show-session:v1': 'unattributed',
    'binderdex:show-purchase-queue:v1': JSON.stringify([{ op: 'add', purchase: purchase('legacy', 1) }]),
  });
  const first = showPurchaseStore(db, 'account', OWNER);
  const second = showPurchaseStore(db, 'account', 'new-owner');
  const partner = showPurchaseStore(db, 'different-account', OWNER);
  await first.update(NOW, (current) => changeShowRecord(current, { purchases: [purchase('a', 1)] }, NOW));
  const remote = new FakeAccount();
  await syncShowPurchases({ store: second, remote, now: NOW });
  assert.equal(remote.inserts, 0);
  assert.deepEqual((await partner.read(NOW)).session.purchases, []);
  let active = true;
  remote.listSince = async () => {
    active = false;
    return [...remote.rows.values()];
  };
  await assert.rejects(syncShowPurchases({ store: first, remote, now: NOW, active: () => active }), /inactive-show/);
  assert.equal(remote.rows.get('a')?.owner_user_id, OWNER);
  assert.equal((await first.read(NOW)).queue.length, 0);
  assert.deepEqual((await second.read(NOW)).session.purchases, []);
  assert.equal(await db.get('binderdex:show-session:v1'), 'unattributed');
  assert.equal(remote.rows.has('legacy'), false);
});

for (const lostReply of [true, false]) {
  test(
    'undo while a bundle is uploading survives ' + (lostReply ? 'lost acknowledgement' : 'delayed success'),
    async () => {
      const store = showPurchaseStore(createMemoryStore(), 'actor', OWNER);
      const remote = new FakeAccount();
      const entries = [purchase('a', 1), purchase('b', 1)];
      await store.update(NOW, (current) => changeShowRecord(current, { purchases: entries }, NOW));
      const insert = remote.insert.bind(remote);
      remote.insert = async (rows) => {
        await insert(rows);
        await store.update(NOW, (current) => changeShowRecord(current, { remove: ['a', 'b'] }, NOW));
        if (lostReply) throw new Error('lost-reply');
      };
      const sent = syncShowPurchases({ store, remote, now: NOW });
      if (lostReply) await assert.rejects(sent, /lost-reply/);
      else await sent;
      const after = await store.read(NOW);
      assert.deepEqual(after.session.purchases, []);
      assert.deepEqual(
        after.queue.map((op) => op.op),
        ['remove', 'remove'],
      );
      await syncShowPurchases({ store, remote, now: NOW });
      assert.equal(remote.rows.size, 0);
      assert.deepEqual((await store.read(NOW)).queue, []);
    },
  );
}

test('clear during a pull excludes stale purchases on this device and retains a new local purchase', async () => {
  const store = showPurchaseStore(createMemoryStore(), 'actor', OWNER);
  const remote = new FakeAccount();
  const old = purchase('old', 3);
  await remote.insert([toShowPurchaseRow(old, OWNER)]);
  remote.listSince = async () => {
    await store.update(NOW, ({ queue }) => ({ queue, session: clearedShowSession(NOW - 120000) }));
    await store.update(NOW, (current) => changeShowRecord(current, { purchases: [purchase('new', 1)] }, NOW));
    return [...remote.rows.values()];
  };
  await syncShowPurchases({ store, remote, now: NOW });
  const result = await store.read(NOW);
  assert.deepEqual(
    result.session.purchases.map((p) => p.id),
    ['new'],
  );
  assert.equal(result.queue.length, 1);
  assert.equal(remote.rows.size, 1);
});

test('two writers and more than 500 mixed offline operations survive reopen and sync', async () => {
  const db = createMemoryStore();
  const a = showPurchaseStore(db, 'actor', OWNER);
  const b = showPurchaseStore(db, 'actor', OWNER);
  const batch = (prefix: string) => Array.from({ length: 260 }, (_, i) => purchase(prefix + i, 1));
  await Promise.all([
    a.update(NOW, (r) => changeShowRecord(r, { purchases: batch('a') }, NOW)),
    b.update(NOW, (r) => changeShowRecord(r, { purchases: batch('b') }, NOW)),
  ]);
  await b.update(NOW, (r) => changeShowRecord(r, { remove: ['b1'] }, NOW));
  const store = showPurchaseStore(db, 'actor', OWNER);
  assert.equal((await store.read(NOW)).queue.length, 520);
  const remote = new FakeAccount();
  await syncShowPurchases({ store, remote, now: NOW });
  assert.equal(remote.rows.size, 519);
  assert.equal(remote.rows.has('a0'), true);
  assert.equal(remote.rows.has('b1'), false);
  assert.equal((await store.read(NOW)).session.purchases.length, 519);
});
