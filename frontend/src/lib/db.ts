import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Memo, StoredImage } from '../types/memo';

interface FolioDB extends DBSchema {
  memos: {
    key: string;
    value: Memo;
    indexes: { 'by-updated': string };
  };
  images: {
    key: string;
    value: StoredImage;
  };
  meta: {
    key: string;
    value: {
      key: string;
      value: string;
    };
  };
}

const DB_NAME = 'folio-markdown-memo-db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<FolioDB>> | null = null;

function getDb(): Promise<IDBPDatabase<FolioDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FolioDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('memos')) {
          const store = db.createObjectStore('memos', { keyPath: 'id' });
          store.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('images')) {
          db.createObjectStore('images', { keyPath: 'path' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export function sortMemosDesc(memos: Memo[]): Memo[] {
  return [...memos].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function getAllMemos(): Promise<Memo[]> {
  const db = await getDb();
  const memos = await db.getAll('memos');
  return sortMemosDesc(memos);
}

export async function putMemo(memo: Memo): Promise<void> {
  const db = await getDb();
  await db.put('memos', memo);
}

export async function putMemosBulk(memos: Memo[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('memos', 'readwrite');
  for (const memo of memos) {
    await tx.store.put(memo);
  }
  await tx.done;
}

export async function deleteMemoById(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('memos', id);
}

export async function replaceMemoId(oldId: string, updatedMemo: Memo): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('memos', 'readwrite');
  if (oldId !== updatedMemo.id) {
    await tx.store.delete(oldId);
  }
  await tx.store.put(updatedMemo);
  await tx.done;
}

// ===== 画像キャッシュ（IndexedDB） =====

export async function getCachedImage(path: string): Promise<StoredImage | undefined> {
  const db = await getDb();
  return db.get('images', path);
}

export async function putCachedImage(image: StoredImage): Promise<void> {
  const db = await getDb();
  await db.put('images', image);
}

export async function getPendingUploadImages(): Promise<StoredImage[]> {
  const db = await getDb();
  const all = await db.getAll('images');
  return all.filter((img) => !img.uploaded);
}

// ===== メタ情報 =====

export async function getMetaValue(key: string): Promise<string | null> {
  const db = await getDb();
  const entry = await db.get('meta', key);
  return entry ? entry.value : null;
}

export async function setMetaValue(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key, value });
}
