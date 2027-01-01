import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '@/lib/offline-store/kv';
import { createSlotOfflineQueue } from '@/lib/collection/slot-offline-queue';
import { importFingerprint, newImportBatch, previousImport } from '@/lib/collection/import-progress';
import { importCatalog, planImport, type ImportCopy } from '@/lib/collection/import-plan';
import { readSyntheticComplete } from './fixtures/slot-durable-session';

test('reopening a CSV resumes only its latest run across queued and acknowledged batches', async () => {
  const ownerUserId = 'owner';
  const scope = { deviceId: 'device', workspaceId: 'holofolder', accountId: ownerUserId, ownerUserId };
  const collectionId = '00000000-0000-4000-8000-000000000001';
  const store = createMemoryStore();
  const queue = createSlotOfflineQueue(store, scope);
  const base = await readSyntheticComplete({
    ownerUserId,
    inventoryRevision: 1,
    items: [],
    placements: [],
    collections: [
      { id: collectionId, ownerUserId, name: 'Cards', kind: 'binder', defaultPresentation: 'binder', version: 1 },
    ],
    binders: [{ collectionId, ownerUserId, layoutRevision: 1, presetManifest: null, slots: [] }],
  });
  await queue.saveSnapshot(base);
  const copies: ImportCopy[] = Array.from({ length: 51 }, () => ({
    card: {
      id: 'synthetic',
      name: 'Synthetic',
      localId: '1',
      language: 'en',
      set: { id: 'test', name: 'Test' },
      dexIds: [],
    },
    language: 'en',
    finish: 'normal',
    grading: null,
  }));
  const csv = 'synthetic file';
  const key = await importFingerprint(csv, copies);
  const batchId = newImportBatch(key);
  const context = () => ({
    source: 'app' as const,
    clientId: 'device',
    operationId: crypto.randomUUID(),
    batchId,
    clientOccurredAt: null,
  });
  const catalog = importCatalog(copies);
  const { intents } = planImport({ snapshot: base, collectionId, copies, context });
  await queue.enqueue(intents[0], catalog);
  const reopen = () => createSlotOfflineQueue(store, scope).read();
  const queued = await reopen();
  const expected = { batchId, accepted: 50, matches: true };
  assert.deepEqual(previousImport(queued, collectionId, key), expected);
  assert.equal(previousImport(queued, 'another-binder', key), null);
  assert.equal(previousImport(queued, collectionId, await importFingerprint('another file', copies)), null);
  const changed = await importFingerprint(csv, copies.slice(1));
  assert.deepEqual(previousImport(queued, collectionId, changed), { ...expected, matches: false });

  const accepted = await readSyntheticComplete(queued.optimistic!);
  await queue.replay(
    async (intent) => ({
      status: 200,
      operationId: intent.request.operationId,
      inventoryRevision: accepted.inventoryRevision,
    }),
    () => scope,
    100,
    catalog,
    () => readSyntheticComplete(accepted),
  );
  const saved = await reopen();
  assert.equal(saved.pending.length, 0);
  assert.deepEqual(previousImport(saved, collectionId, key), expected);
  // The inventory advanced while the sheet was closed. Only the remaining copy should be planned on the new base.
  const updated = await readSyntheticComplete({ ...accepted, inventoryRevision: accepted.inventoryRevision + 1 });
  await queue.saveSnapshot(updated);
  const rest = planImport({ snapshot: updated, collectionId, copies: copies.slice(expected.accepted), context });
  await queue.enqueue(rest.intents[0], catalog);
  const finished = await reopen();
  assert.equal(finished.optimistic?.items.length, 51);
  assert.deepEqual(previousImport(finished, collectionId, key), { ...expected, accepted: 51 });
  const cancelled = {
    ...finished,
    pending: [],
    receipts: [
      ...finished.receipts,
      {
        intent: rest.intents[0],
        operationId: rest.intents[0].request.operationId,
        outcome: 'cancelled' as const,
      },
    ],
  };
  assert.deepEqual(previousImport(cancelled, collectionId, key), expected);
  const next = newImportBatch(key);
  const repeat = planImport({
    snapshot: finished.optimistic!,
    collectionId,
    copies,
    context: () => ({ ...context(), batchId: next }),
  });
  await queue.enqueue(repeat.intents[0], catalog);
  assert.deepEqual(previousImport(await reopen(), collectionId, key), { ...expected, batchId: next });
});
