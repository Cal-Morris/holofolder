// The picture scanner on the device: downloads the DINOv3 model, the onnxruntime-web runtime and the fingerprint
// index for the languages someone collects, keeps them in the `binderdex-offline` IndexedDB store so scanning works
// offline, and runs matches in a Web Worker (lib/card-picture-worker.ts). Nothing loads until the first scan or the
// "Download scanner for offline" switch; until then scanning reads text only.
import { getOfflineStore, type OfflineKeyValueStore } from '@/lib/offline-store/kv';
import { pictureIndexLanguages, type PictureMatch } from '@/lib/card-picture-match';
import type { PictureWorkerRequest, PictureWorkerResponse } from '@/lib/card-picture-worker';
import { PICTURE_MODEL_BASE_URL, PICTURE_MODEL_FILES } from '@/lib/card-picture-fingerprint';
import {
  pictureWorkerTransition,
  type PictureDownload,
  type PictureWorkerEvent,
  type PictureWorkerLifecycle,
} from '@/lib/picture-scanner-state';

const ASSETS = 'https://assets.holofolder.com/pokemon/tcg';
export { ONNX_RUNTIME_VERSION, PICTURE_MODEL_BASE_URL, PICTURE_MODEL_FILES } from '@/lib/card-picture-fingerprint';
/** The published fingerprint index (lib/card-assets/fingerprints.ts FINGERPRINT_PREFIX). */
export const PICTURE_INDEX_BASE_URL = withSlash(
  process.env.NEXT_PUBLIC_PICTURE_INDEX_BASE_URL || `${ASSETS}/fingerprints/v1/dinov3-vits16-q8/`,
);
/** Download size of the model and runtime, for the switch's label before anything is fetched. */
export const PICTURE_MODEL_BYTES = 183_889 + 21_762_048 + 14_848_852;

const KEY = 'picture-scanner:';
const FILE_NAMES = ['runtime', 'model', 'modelData'] as const;
const FILE_KEYS = FILE_NAMES.map((name) => `${KEY}${name}`);
const MANIFEST_KEY = `${KEY}manifest`;

function withSlash(url: string) {
  return url.endsWith('/') ? url : `${url}/`;
}

interface IndexManifest {
  languages: Record<string, { count: number; vectors: string; ids: string; bytes: number }>;
}
interface StoredIndex {
  vectors: string;
  ids: string[];
  data: ArrayBuffer;
}

function isManifest(value: unknown): value is IndexManifest {
  const languages = (value as IndexManifest | null)?.languages;
  return (
    !!languages &&
    typeof languages === 'object' &&
    Object.values(languages).every((files) => typeof files?.vectors === 'string' && typeof files?.ids === 'string')
  );
}

// Card languages in the collection, set by the binder (lib/card-picture-match.ts maps them to index languages).
let collectedLanguages: string[] = ['en'];
export function setPictureScannerLanguages(languages: Iterable<string>) {
  collectedLanguages = [...new Set(languages)];
}
export function getPictureScannerLanguages() {
  return collectedLanguages;
}

export interface PictureScannerStatus {
  /** Model, runtime and every wanted language's index are on this device. */
  ready: boolean;
  /** Languages whose index is on this device. */
  languages: string[];
  /** Bytes on the device now, or (when nothing is) roughly what a download takes. */
  bytes: number;
}

function store(): OfflineKeyValueStore {
  const offline = getOfflineStore();
  if (!offline) throw new Error('This browser can’t store the picture scanner.');
  return offline;
}

export async function getPictureScannerStatus(): Promise<PictureScannerStatus> {
  const offline = getOfflineStore();
  if (!offline) return { ready: false, languages: [], bytes: PICTURE_MODEL_BYTES };
  const [[manifest, ...files], indexKeys] = await Promise.all([
    offline.getMany<unknown>([MANIFEST_KEY, ...FILE_KEYS]),
    offline.keys(`${KEY}index:`),
  ]);
  const languages = indexKeys.map((key) => key.slice(`${KEY}index:`.length));
  const modelReady = files.every((file) => file instanceof ArrayBuffer);
  const wanted = isManifest(manifest)
    ? pictureIndexLanguages(collectedLanguages, Object.keys(manifest.languages))
    : null;
  const ready = modelReady && !!wanted?.length && wanted.every((language) => languages.includes(language));
  const indexBytes = isManifest(manifest)
    ? (modelReady ? languages : (wanted ?? [])).reduce(
        (sum, language) => sum + (manifest.languages[language]?.bytes ?? 0),
        0,
      )
    : 0;
  return { ready, languages, bytes: (modelReady || !languages.length ? PICTURE_MODEL_BYTES : 0) + indexBytes };
}

async function fetchManifest() {
  const response = await fetch(`${PICTURE_INDEX_BASE_URL}manifest.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`The scanner index isn’t available (${response.status}).`);
  const manifest: unknown = await response.json().catch(() => null);
  if (!isManifest(manifest)) throw new Error('The scanner index isn’t available right now.');
  return manifest;
}

async function fetchBytes(url: string, onBytes: (bytes: number) => void) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}).`);
  const counted = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        onBytes(chunk.byteLength);
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(counted).arrayBuffer();
}

let download: Promise<void> | null = null;
let downloadState: PictureDownload = { kind: 'idle' };
const downloadListeners = new Set<(state: PictureDownload) => void>();
function publishDownload(state: PictureDownload) {
  downloadState = state;
  for (const listener of downloadListeners) listener(state);
}

/** Follows any download's progress, including one already running (told straight away). Returns the unsubscribe. */
export function subscribePictureDownload(listener: (state: PictureDownload) => void) {
  downloadListeners.add(listener);
  if (downloadState.kind === 'downloading') listener(downloadState);
  return () => void downloadListeners.delete(listener);
}

/**
 * Fetches whatever isn't on the device yet (the model once, then an index per collected language, replaced when a
 * newer one is published). Progress (bytes so far and the expected total) goes to `subscribePictureDownload`.
 */
export function downloadPictureScanner() {
  download ??= (async () => {
    const offline = store();
    const manifest = await fetchManifest();
    const languages = pictureIndexLanguages(collectedLanguages, Object.keys(manifest.languages));
    const [have, stored] = await Promise.all([
      offline.getMany<unknown>(FILE_KEYS),
      offline.getMany<StoredIndex>(languages.map((language) => `${KEY}index:${language}`)),
    ]);
    const files = FILE_NAMES.filter((_, index) => !(have[index] instanceof ArrayBuffer));
    const indexes = languages.filter(
      (language, index) => stored[index]?.vectors !== manifest.languages[language].vectors,
    );
    const total =
      (files.length ? PICTURE_MODEL_BYTES : 0) +
      indexes.reduce((sum, language) => sum + manifest.languages[language].bytes, 0);
    let loaded = 0;
    const onBytes = (bytes: number) =>
      publishDownload({ kind: 'downloading', loaded: (loaded += bytes), total: Math.max(total, loaded) });
    publishDownload({ kind: 'downloading', loaded: 0, total });
    const saveFile = async (name: (typeof FILE_NAMES)[number]) =>
      offline.set(`${KEY}${name}`, await fetchBytes(`${PICTURE_MODEL_BASE_URL}${PICTURE_MODEL_FILES[name]}`, onBytes));
    const saveIndex = async (language: string) => {
      const files = manifest.languages[language];
      const [data, ids] = await Promise.all([
        fetchBytes(`${PICTURE_INDEX_BASE_URL}${files.vectors}`, onBytes),
        fetchBytes(`${PICTURE_INDEX_BASE_URL}${files.ids}`, onBytes),
      ]);
      const parsed: unknown = JSON.parse(new TextDecoder().decode(ids));
      if (!Array.isArray(parsed) || data.byteLength !== parsed.length * 384)
        throw new Error('The scanner index download is incomplete.');
      await offline.set(`${KEY}index:${language}`, { vectors: files.vectors, ids: parsed, data } satisfies StoredIndex);
    };
    await Promise.all([...files.map(saveFile), ...indexes.map(saveIndex)]);
    await offline.set(MANIFEST_KEY, manifest);
    if (indexes.length || files.length) stopWorker();
  })().finally(() => {
    download = null;
    publishDownload({ kind: 'idle' });
  });
  return download;
}

/** Starts a download in the background when it's sensible (online, no data saver), for the first scan online. */
export function warmPictureScanner() {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!navigator.onLine || saveData || download) return;
  void getPictureScannerStatus()
    .then((status) => (status.ready ? undefined : downloadPictureScanner()))
    .catch((error) => console.info('[holofolder] Picture scanner not downloaded:', error));
}

export async function removePictureScanner() {
  // A download still running would write the files back after they're removed.
  await download?.catch(() => undefined);
  stopWorker();
  const offline = store();
  const keys = await offline.keys(KEY);
  await Promise.all(keys.map((key) => offline.delete(key)));
}

// The matching worker (lifecycle in lib/picture-scanner-state.ts). Requests wait in `pending` for the worker's reply;
// stopping the worker or a crash fails them, so a scan never waits on a worker that's gone.
let lifecycle: PictureWorkerLifecycle<Worker> = { kind: 'stopped', generation: 0 };
let starting: Promise<boolean> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let nextId = 0;
const pending = new Map<number, (response: PictureWorkerResponse) => void>();

function sendWorker(event: PictureWorkerEvent<Worker>) {
  const before = lifecycle;
  lifecycle = pictureWorkerTransition(lifecycle, event);
  if (before.kind === 'ready' && lifecycle.kind === 'stopped') {
    before.worker.terminate();
    failPending('The picture scanner stopped.');
  }
  if (lifecycle.kind === 'stopped' || lifecycle.kind === 'unavailable') starting = null;
  return lifecycle !== before;
}

function failPending(message: string) {
  for (const [id, settle] of pending) settle({ type: 'error', id, message });
}

function stopWorker() {
  sendWorker({ type: 'stop' });
}

/** Loads the cached model and index into the worker; false when the scanner isn't downloaded. */
function startWorker() {
  if (lifecycle.kind === 'ready') return Promise.resolve(true);
  if (lifecycle.kind === 'unavailable') return Promise.resolve(false);
  if (starting) return starting;
  sendWorker({ type: 'start' });
  const { generation } = lifecycle;
  let created: Worker | null = null;
  starting = (async () => {
    const offline = getOfflineStore();
    if (!offline || typeof Worker === 'undefined') return false;
    const indexKeys = await offline.keys(`${KEY}index:`);
    const [[runtime, model, modelData], indexes] = await Promise.all([
      offline.getMany<ArrayBuffer>(FILE_KEYS),
      offline.getMany<StoredIndex>(indexKeys),
    ]);
    if (![runtime, model, modelData].every((file) => file instanceof ArrayBuffer) || !indexes.length) return false;
    // Stopped while reading the files (a download replaced them): leave it to the next start.
    if (lifecycle.kind !== 'starting' || lifecycle.generation !== generation) return false;
    const languages = indexKeys.map((key) => key.slice(`${KEY}index:`.length));
    const worker = (created = new Worker(new URL('./card-picture-worker.ts', import.meta.url), { type: 'module' }));
    const loaded = new Promise<boolean>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<PictureWorkerResponse>) => {
        if (data.type === 'ready') resolve(true);
        else if (data.type === 'error' && data.id === undefined) reject(new Error(data.message));
        else if ('id' in data && data.id !== undefined) pending.get(data.id)?.(data);
      };
      worker.onerror = (event) => {
        const error = new Error(event.message || 'The picture scanner failed to start.');
        reject(error);
        // A crash after it started: stop it, so waiting matches fail and the next scan starts a fresh one.
        if (lifecycle.kind === 'ready' && lifecycle.worker === worker) stopWorker();
      };
    });
    const request: PictureWorkerRequest = {
      type: 'init',
      runtime: runtime!,
      model: model!,
      modelData: modelData!,
      indexes: indexes.map((index, at) => ({ language: languages[at], ids: index!.ids, vectors: index!.data })),
    };
    worker.postMessage(request, [runtime!, model!, modelData!, ...indexes.map((index) => index!.data)]);
    // A stop while it loaded makes this start stale: it isn't kept, and the next scan starts afresh.
    return (await loaded) && sendWorker({ type: 'started', generation, worker });
  })()
    .catch((error) => {
      console.info('[holofolder] Picture scanner unavailable:', error);
      return false;
    })
    .then((ok) => {
      if (!ok) {
        if (lifecycle.kind !== 'ready' || lifecycle.worker !== created) created?.terminate();
        sendWorker({ type: 'failed', generation });
      }
      return ok;
    });
  return starting;
}

const ONLINE_LANGUAGES = ['en', 'ja'];

async function matchCardPictureOnline(blob: Blob, signal?: AbortSignal): Promise<PictureScan | null> {
  if (!navigator.onLine) return null;
  try {
    const languages = pictureIndexLanguages(collectedLanguages, ONLINE_LANGUAGES).join(',');
    const response = await fetch(`/app/api/card-identify?languages=${languages}`, {
      method: 'POST',
      body: blob,
      headers: { 'Content-Type': blob.type || 'image/jpeg' },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { matches, ms } = (await response.json()) as {
      matches?: PictureMatch[];
      ms?: { decode: number; embed: number; search: number };
    };
    if (!Array.isArray(matches)) return null;
    return { matches, ms: { embed: (ms?.decode ?? 0) + (ms?.embed ?? 0), match: ms?.search ?? 0 } };
  } catch (error) {
    console.info('[holofolder] Online picture match failed:', error);
    return null;
  }
}

export interface PictureScan {
  matches: PictureMatch[];
  ms: { embed: number; match: number };
}

/**
 * The closest cards to a crop (data URL or image): on this device when the scanner is downloaded, else from the
 * server matcher when online (the same model and index, so the same matches), else null.
 */
export async function matchCardPicture(image: string | Blob, signal?: AbortSignal): Promise<PictureScan | null> {
  const blob = typeof image === 'string' ? await (await fetch(image)).blob() : image;
  if (!(await startWorker()) || lifecycle.kind !== 'ready') return matchCardPictureOnline(blob, signal);
  const { worker } = lifecycle;
  // One crop at a time: the WASM session runs one inference at a time anyway.
  const run = queue.then(
    () =>
      new Promise<PictureScan>((resolve, reject) => {
        const id = ++nextId;
        pending.set(id, (data) => {
          pending.delete(id);
          if (data.type === 'result') resolve({ matches: data.matches ?? [], ms: data.ms });
          else reject(new Error(data.type === 'error' ? data.message : 'Unexpected scanner reply'));
        });
        // Stopped while this waited its turn: fail now rather than post to a terminated worker.
        if (lifecycle.kind !== 'ready' || lifecycle.worker !== worker)
          pending.get(id)?.({ type: 'error', id, message: 'The picture scanner stopped.' });
        else worker.postMessage({ type: 'match', id, image: blob } satisfies PictureWorkerRequest);
      }),
  );
  queue = run.catch(() => undefined);
  return run.catch((error) => {
    console.info('[holofolder] Picture match failed:', error);
    return null;
  });
}
