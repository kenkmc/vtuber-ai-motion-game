export interface SharedMediaItem {
  id: string;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  createdAt: number;
  expiresAt: number;
}

const TTL_MS = 10 * 60 * 1000; // 10 分鐘自動過期銷毀，保障校園師生隱私
const MAX_ITEMS = 20;

declare global {
  // eslint-disable-next-line no-var
  var __jcmkecShareStore: Map<string, SharedMediaItem> | undefined;
}

function getStore(): Map<string, SharedMediaItem> {
  if (!globalThis.__jcmkecShareStore) {
    globalThis.__jcmkecShareStore = new Map<string, SharedMediaItem>();
  }
  return globalThis.__jcmkecShareStore;
}

export function purgeExpiredShares() {
  const store = getStore();
  const now = Date.now();
  for (const [key, item] of store.entries()) {
    if (item.expiresAt <= now) {
      store.delete(key);
    }
  }
  while (store.size > MAX_ITEMS) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

export function saveSharedMedia(params: {
  id: string;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}): SharedMediaItem {
  purgeExpiredShares();
  const store = getStore();
  const now = Date.now();
  const item: SharedMediaItem = {
    id: params.id,
    buffer: params.buffer,
    mimeType: params.mimeType,
    fileName: params.fileName,
    createdAt: now,
    expiresAt: now + TTL_MS,
  };
  store.set(params.id, item);
  return item;
}

export function getSharedMedia(id: string): SharedMediaItem | null {
  purgeExpiredShares();
  const store = getStore();
  return store.get(id) ?? null;
}

export function deleteSharedMedia(id: string): boolean {
  const store = getStore();
  return store.delete(id);
}
