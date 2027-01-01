import type { SlotOfflineRecord } from '@/lib/collection/slot-offline-queue';
import type { ImportCopy } from '@/lib/collection/import-plan';

async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Only the local queue sees this tag. Never persist the CSV, filename or skipped rows. */
export async function importFingerprint(text: string, copies: ImportCopy[]) {
  const identity = copies.map(({ card, language, finish, grading }) => [
    card.canonicalId ?? card.id,
    language,
    finish,
    grading,
  ]);
  const [file, matches] = await Promise.all([digest(text), digest(JSON.stringify(identity))]);
  return { prefix: `csv:${file}:`, matches };
}

export type ImportFingerprint = Awaited<ReturnType<typeof importFingerprint>>;

export function newImportBatch({ prefix, matches }: ImportFingerprint) {
  return prefix + matches + ':' + crypto.randomUUID();
}

/** Queue receipts and pending entries are the durable record, including a commit followed by a crash. */
export function previousImport(record: SlotOfflineRecord, collectionId: string, fingerprint: ImportFingerprint) {
  let batchId: string | null = null;
  let accepted = 0;
  // A reconciliation discards a suffix. Count only acknowledged commands and ones still on the device.
  for (const entry of [...record.receipts, ...record.pending]) {
    const { intent } = entry;
    const tag = intent.context.batchId;
    if (
      ('outcome' in entry && entry.outcome !== 'acknowledged') ||
      intent.kind !== 'inventory' ||
      !tag?.startsWith(fingerprint.prefix) ||
      intent.request.collections[0]?.collectionId !== collectionId
    )
      continue;
    if (tag !== batchId) {
      batchId = tag;
      accepted = 0;
    }
    accepted += intent.request.commands.length;
  }
  return batchId && accepted
    ? { batchId, accepted, matches: batchId.startsWith(fingerprint.prefix + fingerprint.matches + ':') }
    : null;
}
