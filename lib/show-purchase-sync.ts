// Show purchases on the account (public.show_purchases), offline-first. Pure and client-safe.
// Every purchase or undo goes into a local queue first; a sync pushes the queue (inserts are idempotent on
// (owner_user_id, client_id), so a retry or a second tab can't duplicate a purchase), then pulls the
// account's purchases for the current show so the tally survives a reinstall and the shared partner sees it.
import {
  SHOW_SESSION_MAX_AGE_MS,
  addShowPurchase,
  parseShowSession,
  removeShowPurchases,
  type ShowPurchase,
  type ShowSession,
} from './show-session';
import type { AtomicOfflineStore } from './offline-store/kv';

export type ShowPurchaseOp = { op: 'add'; purchase: ShowPurchase } | { op: 'remove'; id: string };

export interface ShowPurchaseRow {
  owner_user_id: string;
  client_id: string;
  card_id: string;
  card_name: string;
  language: string;
  finish: string;
  price: number;
  market_price: number | null;
  currency: string;
  bought_at: string;
  bundle_id: string | null;
}

export const SHOW_PURCHASE_COLUMNS =
  'owner_user_id,client_id,card_id,card_name,language,finish,price,market_price,currency,bought_at,bundle_id';

const isOp = (value: unknown): value is ShowPurchaseOp => {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  if (entry.op === 'remove') return typeof entry.id === 'string';
  if (entry.op !== 'add' || !entry.purchase || typeof entry.purchase !== 'object') return false;
  const purchase = entry.purchase as Record<string, unknown>;
  return (
    typeof purchase.id === 'string' &&
    typeof purchase.cardId === 'string' &&
    typeof purchase.price === 'number' &&
    typeof purchase.currency === 'string' &&
    typeof purchase.at === 'number'
  );
};

const opId = (op: ShowPurchaseOp) => (op.op === 'add' ? op.purchase.id : op.id);
const opIds = (queue: readonly ShowPurchaseOp[], kind: ShowPurchaseOp['op']) =>
  queue.flatMap((op) => (op.op === kind ? [opId(op)] : []));

export function queueShowPurchaseAdds(
  queue: readonly ShowPurchaseOp[],
  purchases: readonly ShowPurchase[],
): ShowPurchaseOp[] {
  return [...queue, ...purchases.map((purchase) => ({ op: 'add' as const, purchase }))];
}

// A queued insert may already have reached the account. Keep a delete even when its acknowledgement was lost.
export function queueShowPurchaseRemovals(queue: readonly ShowPurchaseOp[], ids: readonly string[]): ShowPurchaseOp[] {
  const drop = new Set(ids);
  return [...queue.filter((op) => !drop.has(opId(op))), ...Array.from(drop, (id) => ({ op: 'remove' as const, id }))];
}

/** Drops exactly the ops a sync sent, keeping anything queued while it ran. */
export function withoutSentOps(queue: readonly ShowPurchaseOp[], sent: readonly ShowPurchaseOp[]): ShowPurchaseOp[] {
  const sentKeys = new Set(sent.map((op) => `${op.op}:${opId(op)}`));
  return queue.filter((op) => !sentKeys.has(`${op.op}:${opId(op)}`));
}

export function toShowPurchaseRow(purchase: ShowPurchase, ownerUserId: string): ShowPurchaseRow {
  return {
    owner_user_id: ownerUserId,
    client_id: purchase.id,
    card_id: purchase.cardId,
    card_name: purchase.cardName,
    language: purchase.language || 'en',
    finish: purchase.finish || 'normal',
    price: purchase.price,
    market_price: purchase.marketPrice,
    currency: purchase.currency,
    bought_at: new Date(purchase.at).toISOString(),
    bundle_id: purchase.bundleId ?? null,
  };
}

const toNumber = (value: unknown) =>
  typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;

export function fromShowPurchaseRow(row: Partial<Record<keyof ShowPurchaseRow, unknown>>): ShowPurchase | null {
  const price = toNumber(row.price);
  const market = row.market_price === null || row.market_price === undefined ? null : toNumber(row.market_price);
  const at = typeof row.bought_at === 'string' ? Date.parse(row.bought_at) : NaN;
  if (typeof row.client_id !== 'string' || typeof row.card_id !== 'string' || typeof row.currency !== 'string')
    return null;
  if (!Number.isFinite(price) || price < 0 || !Number.isFinite(at)) return null;
  return {
    id: row.client_id,
    cardId: row.card_id,
    cardName: typeof row.card_name === 'string' ? row.card_name : row.card_id,
    language: typeof row.language === 'string' ? row.language : 'en',
    finish: typeof row.finish === 'string' ? row.finish : 'normal',
    price,
    marketPrice: market !== null && Number.isFinite(market) ? market : null,
    currency: row.currency,
    at,
    ...(typeof row.bundle_id === 'string' && row.bundle_id ? { bundleId: row.bundle_id } : {}),
  };
}

/** Account purchases from this moment on belong to the current show. */
export function showSyncWindowStart(session: ShowSession, now: number): number {
  return Math.max(now - SHOW_SESSION_MAX_AGE_MS, session.clearedAt ?? 0);
}

/**
 * The tally after a pull: the account's purchases for this show, plus this device's purchases still waiting
 * to be sent. A purchase that was synced before but is gone from the account (undone on another device) is
 * dropped, unless it was sent in this very sync (`justSent`: a read can lag the write); one with a removal
 * still queued stays out.
 */
export function reconcileShowSession(
  session: ShowSession,
  remote: readonly ShowPurchase[],
  queue: readonly ShowPurchaseOp[],
  since: number,
  justSent: ReadonlySet<string> = new Set(),
): ShowSession {
  const unsent = new Set([...opIds(queue, 'add'), ...justSent]);
  const removing = new Set(opIds(queue, 'remove'));
  const remoteIds = new Set(remote.map((purchase) => purchase.id));
  const byId = new Map<string, ShowPurchase>();
  for (const purchase of session.purchases) {
    if (removing.has(purchase.id)) continue;
    if (purchase.at >= since && !unsent.has(purchase.id) && !remoteIds.has(purchase.id)) continue;
    byId.set(purchase.id, purchase);
  }
  for (const purchase of remote) {
    if (purchase.at < since || removing.has(purchase.id) || byId.has(purchase.id)) continue;
    byId.set(purchase.id, purchase);
  }
  const purchases = Array.from(byId.values()).toSorted((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const earliest = purchases[0]?.at;
  const startedAt =
    earliest === undefined
      ? session.startedAt
      : session.purchases.length === 0
        ? earliest
        : Math.min(session.startedAt, earliest);
  return { ...session, startedAt, purchases };
}

export const sameShowPurchases = (a: ShowSession, b: ShowSession) =>
  a.startedAt === b.startedAt &&
  a.purchases.length === b.purchases.length &&
  a.purchases.every((purchase, index) => purchase.id === b.purchases[index].id);

/** The account side, so the sync can be tested without Supabase. Each call throws on failure. */
export interface ShowPurchaseRemote {
  insert(rows: ShowPurchaseRow[]): Promise<void>;
  remove(clientIds: string[]): Promise<void>;
  listSince(sinceIso: string): Promise<Array<Partial<Record<keyof ShowPurchaseRow, unknown>>>>;
}

export type ShowPurchaseChange = { purchases: ShowPurchase[] } | { remove: string[] };
export type ShowRecord = { session: ShowSession; queue: ShowPurchaseOp[] };

// The old device-global keys have no trustworthy owner. Never infer one from whoever next signs in.
export function showRecordKey(accountId: string, ownerUserId: string) {
  if (!accountId || !ownerUserId) throw new Error('missing-show-scope');
  return 'show-purchases:v2:' + JSON.stringify([accountId, ownerUserId]);
}

export function readShowRecord(raw: unknown, now: number): ShowRecord {
  if (raw === undefined) return { session: { startedAt: now, purchases: [] }, queue: [] };
  const record = raw as ShowRecord;
  if (!Array.isArray(record?.queue) || !record.queue.every(isOp) || !Array.isArray(record.session?.purchases))
    throw new Error('invalid-show-record');
  return { queue: record.queue, session: parseShowSession(JSON.stringify(record.session), now) };
}

export function changeShowRecord(raw: unknown, change: ShowPurchaseChange, now: number): ShowRecord {
  const { session, queue } = readShowRecord(raw, now);
  if ('remove' in change)
    return {
      session: removeShowPurchases(session, change.remove),
      queue: queueShowPurchaseRemovals(queue, change.remove),
    };
  return {
    session: change.purchases.reduce((next, p) => addShowPurchase(next, p, now), session),
    queue: queueShowPurchaseAdds(queue, change.purchases),
  };
}

export function showPurchaseStore(db: AtomicOfflineStore, accountId: string, ownerUserId: string) {
  const key = showRecordKey(accountId, ownerUserId);
  return {
    key,
    ownerUserId,
    read: async (now: number) => readShowRecord(await db.get(key), now),
    update: (now: number, transform: (current: ShowRecord) => ShowRecord) =>
      db.update(key, (raw) => transform(readShowRecord(raw, now))),
  };
}

export type ShowPurchaseStore = ReturnType<typeof showPurchaseStore>;

export interface ShowPurchaseSyncResult {
  pushed: number;
  removed: number;
  pulled: number;
  changed: boolean;
}

/**
 * Push the queue, then pull this show's purchases. A failed push keeps the queue for the next try (and skips
 * the pull, so nothing unsent is dropped); a failed pull leaves the tally as it is.
 */
export async function syncShowPurchases({
  remote,
  store,
  now = Date.now(),
  active = () => true,
}: {
  remote: ShowPurchaseRemote;
  store: ShowPurchaseStore;
  now?: number;
  active?: () => boolean;
}): Promise<ShowPurchaseSyncResult> {
  const check = () => {
    if (!active()) throw new Error('inactive-show-session');
  };
  const { queue: sent, session } = await store.read(now);
  const adds = sent.flatMap((op) => (op.op === 'add' ? [op.purchase] : []));
  const removals = opIds(sent, 'remove');
  check();
  if (adds.length) await remote.insert(adds.map((purchase) => toShowPurchaseRow(purchase, store.ownerUserId)));
  check();
  if (removals.length) await remote.remove(removals);
  check();
  // A failed pull must not replay a confirmed purchase that a partner has since undone.
  if (sent.length) {
    await store.update(now, (current) => {
      check();
      return { ...current, queue: withoutSentOps(current.queue, sent) };
    });
  }
  check();
  const since = showSyncWindowStart(session, now);
  const rows = await remote.listSince(new Date(since).toISOString());
  const pulled = rows.map((row) => {
    const purchase = fromShowPurchaseRow(row);
    if (!purchase || row.owner_user_id !== store.ownerUserId) throw new Error('invalid-show-pull');
    return purchase;
  });
  let changed = false;
  // Re-read in the commit transaction. Another tab may have added, undone or cleared since the request started.
  await store.update(now, (current) => {
    check();
    const { queue } = current;
    const cutoff = showSyncWindowStart(current.session, now);
    const next = reconcileShowSession(current.session, pulled, queue, cutoff, new Set(adds.map((p) => p.id)));
    changed = !sameShowPurchases(current.session, next);
    return { queue, session: next };
  });
  return { pushed: adds.length, removed: removals.length, pulled: pulled.length, changed };
}
