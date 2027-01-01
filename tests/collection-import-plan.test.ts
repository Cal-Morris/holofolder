import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '@/lib/offline-store/kv';
import { createSlotOfflineQueue } from '@/lib/collection/slot-offline-queue';
import type { SlotCommandSink } from '@/lib/binder-slot-editing';
import { readSyntheticComplete } from './fixtures/slot-durable-session';
import {
  enqueueImport,
  planImport,
  importCatalog,
  resolveImportRows,
  type ImportCopy,
} from '@/lib/collection/import-plan';
import { projectSlotIntent } from '@/lib/collection/slot-optimistic';
import { normalizeInventorySnapshot, type InventorySnapshot } from '@/lib/domain/inventory';
import type { SearchCardResult } from '@/lib/pokemon-card-browse';

// Synthetic snapshot: one binder with a Charizard (Pokémon #6) pocket that also wants the holo 151 Charizard ex, and a
// Pikachu pocket that already holds a copy.
const OWNER = '00000000-0000-4000-8000-0000000000a1';
const BINDER = '00000000-0000-4000-8000-0000000000b1';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function snapshot(): InventorySnapshot {
  const slot = (n: number, pokemonId: number, inventoryItemId: string | null, wantedCards: unknown[] = []) => ({
    id: `slot-${n}`,
    ownerUserId: OWNER,
    collectionId: BINDER,
    target: { kind: 'pokemon', pokemonId },
    inventoryItemId,
    wantedCards,
    status: inventoryItemId ? 'collected' : null,
    version: 1,
    presetOrigin: null,
  });
  return normalizeInventorySnapshot({
    ownerUserId: OWNER,
    inventoryRevision: 4,
    items: [
      {
        id: 'held',
        ownerUserId: OWNER,
        identity: { kind: 'card', cardId: 'synthetic-pikachu', language: 'en', finish: 'normal' },
        grading: null,
        acquiredAt: null,
        version: 1,
      },
    ],
    placements: [{ inventoryItemId: 'held', collectionId: BINDER, slotId: 'slot-2', version: 1 }],
    collections: [
      { id: BINDER, ownerUserId: OWNER, name: 'Dex', kind: 'binder', defaultPresentation: 'binder', version: 2 },
    ],
    binders: [
      {
        ownerUserId: OWNER,
        collectionId: BINDER,
        layoutRevision: 1,
        presetManifest: null,
        slots: [
          slot(1, 6, null, [
            {
              card_id: 'synthetic-charizard-ex',
              card_name: 'Charizard ex',
              card_language: 'en',
              card_finish: 'double_rare',
              added_at: '2026-11-01T00:00:00.000Z',
            },
          ]),
          slot(2, 25, 'held'),
        ],
      },
    ],
  })!;
}
const card = (id: string, dexIds: number[]): SearchCardResult => ({
  id,
  name: id,
  localId: '1',
  language: 'en',
  set: { id: 'synthetic-set', name: 'Synthetic' },
  dexIds,
});
const copy = (id: string, dexIds: number[], extra: Partial<ImportCopy> = {}): ImportCopy => ({
  card: card(id, dexIds),
  language: 'en',
  finish: 'double_rare',
  grading: null,
  ...extra,
});
let op = 0;
const context = () => ({
  source: 'app' as const,
  clientId: null,
  operationId: uuid(900 + ++op),
  batchId: null,
  clientOccurredAt: null,
});
const ids = () => {
  let n = 0;
  return () => uuid(++n);
};

test('fills the pocket made for a card (and its want), appends new cards, keeps duplicates and slabs out of pockets', () => {
  const copies = [
    copy('synthetic-charizard-ex', [6]),
    copy('synthetic-charizard-ex', [6]),
    copy('synthetic-pikachu', [25], { finish: 'normal' }),
    copy('synthetic-mew', [151], {
      grading: {
        provider: { kind: 'known', id: 'psa' },
        grade: '10',
        scale: null,
        designation: null,
        subgrades: [],
        certificate: null,
        holder: null,
        label: { variant: null, assetIds: [] },
      },
    }),
    copy('synthetic-trainer', []),
  ];
  const plan = planImport({ snapshot: snapshot(), collectionId: BINDER, copies, context, newId: ids() });
  assert.deepEqual([plan.filled, plan.appended, plan.unplaced], [1, 1, 3]);
  assert.equal(plan.intents.length, 1);
  const commands = plan.intents[0].request.commands;
  assert.deepEqual(
    commands.map((c) => c.kind),
    ['assign', 'add', 'add', 'add', 'insertAssign'],
  );
  const assign = commands[0];
  assert.ok(assign.kind === 'assign' && assign.fulfillWant?.index === 0 && assign.destination.slot.id === 'slot-1');
  const after = projectSlotIntent(snapshot(), plan.intents[0], importCatalog(copies));
  assert.equal(after.items.length, 6);
  assert.equal(after.binders[0].slots.length, 3);
  assert.equal(after.binders[0].slots[0].wantedCards.length, 0);
});

test('large imports become several intents, each planned on the one before', () => {
  const copies = Array.from({ length: 120 }, (_, n) => copy(`synthetic-card-${n}`, []));
  const plan = planImport({ snapshot: snapshot(), collectionId: BINDER, copies, context, newId: ids() });
  assert.equal(plan.intents.length, 3);
  assert.equal(plan.appended, 120);
  let state = snapshot();
  for (const intent of plan.intents) {
    assert.equal(intent.request.inventoryRevision, state.inventoryRevision);
    state = projectSlotIntent(state, intent, importCatalog(copies));
  }
  assert.equal(state.binders[0].slots.length, 122);
});

test('checks the 5,000-copy limit before expanding an oversized row and excludes unmatched rows', () => {
  const lookup = { language: 'en', finish: 'normal', list: 'owned', cardId: 'synthetic' } as const;
  const row = { row: 2, label: 'Synthetic', quantity: 5000, lookup, grading: null, problem: null, dropped: [] };
  let reads = 0;
  const resolved = new Map([
    [
      JSON.stringify(lookup),
      {
        get card() {
          reads++;
          return card('synthetic', []);
        },
        finish: 'normal' as const,
      },
    ],
  ]);
  const result = resolveImportRows([{ ...row, quantity: 9999, problem: 'Unsupported' }, row], resolved);
  assert.equal(result.copies.length, 5000);
  assert.equal(result.skipped.length, 1);
  assert.throws(() => resolveImportRows([row, { ...row, quantity: 1 }], resolved), /5,000/);
  reads = 0;
  assert.throws(() => resolveImportRows([{ ...row, quantity: 5001 }], resolved), /5,000/);
  assert.equal(reads, 0);
});

test('a 51-copy import retries only the unconfirmed batch and survives reopening the device queue', async () => {
  const scope = { accountUserId: OWNER, ownerUserId: OWNER, sessionId: 'session' };
  const queueScope = { deviceId: 'device', workspaceId: 'holofolder', accountId: OWNER, ownerUserId: OWNER };
  const copies = Array.from({ length: 51 }, () => copy('synthetic-charizard-ex', [6]));
  const selected = importCatalog(copies);
  const { intents } = planImport({ snapshot: snapshot(), collectionId: BINDER, copies, context, newId: ids() });
  const pending = { scope, collectionId: BINDER, intents, accepted: 0 };
  for (const mode of ['rejected', 'lost-receipt', 'wrong-receipt']) {
    const store = createMemoryStore();
    const queue = createSlotOfflineQueue(store, queueScope);
    await queue.saveSnapshot(await readSyntheticComplete(snapshot()));
    const calls: string[] = [];
    const receive: SlotCommandSink = async ({ intent }) => {
      const operationId = intent.request.operationId;
      calls.push(operationId);
      if (calls.length === 2 && mode === 'rejected') throw new Error('queue_storage_unavailable');
      await queue.enqueue(intent, selected);
      if (calls.length === 2 && mode === 'lost-receipt') throw new Error('lost receipt');
      return {
        status: 'saved-on-device',
        operationId: calls.length === 2 ? 'wrong' : operationId,
        refreshError: calls.length === 1 ? 'Could not refresh' : null,
      };
    };
    const failure = await enqueueImport(pending, scope, receive, selected);
    assert.ok(failure);
    assert.equal(failure.remaining.accepted, 50);
    assert.deepEqual(failure.remaining.intents, [intents[1]]);
    for (const key of ['sessionId', 'ownerUserId', 'accountUserId']) {
      await assert.rejects(
        enqueueImport(failure.remaining, { ...scope, [key]: 'different' }, receive, selected),
        /inactive/,
      );
    }
    assert.equal(await enqueueImport(failure.remaining, scope, receive, selected), null);
    assert.deepEqual(
      calls,
      [intents[0], intents[1], intents[1]].map((i) => i.request.operationId),
    );
    const record = await createSlotOfflineQueue(store, queueScope).read();
    assert.deepEqual(
      record.pending.map((p) => p.intent),
      intents,
    );
    const imported = record.optimistic!.items.filter((i) => i.id !== 'held');
    assert.equal(imported.length, 51);
    assert.equal(new Set(imported.map((i) => i.id)).size, 51);
  }
});
