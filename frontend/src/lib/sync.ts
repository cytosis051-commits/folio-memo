import type { Memo, SyncSettings } from '../types/memo';
import {
  deleteMemoById,
  getAllMemos,
  getMetaValue,
  getPendingUploadImages,
  putMemo,
  putMemosBulk,
  replaceMemoId,
  setMetaValue,
  sortMemosDesc,
} from './db';
import { gasDeleteMemo, gasListMemos, gasSaveMemo, type GasCredentials } from './gasApi';
import { uploadCachedImageToDrive } from './images';
import { createSampleMemos } from './sampleMemos';
import { isGasConfigured } from './settings';

const META_SEEDED_KEY = 'samples_seeded_v1';
const META_LAST_SYNCED_KEY = 'last_synced_at';

function toCreds(settings: SyncSettings): GasCredentials {
  return {
    gasUrl: settings.gasUrl,
    folderId: settings.folderId,
    passcode: settings.passcode,
  };
}

export function createLocalMemoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `local_${crypto.randomUUID()}`;
  }
  return `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 起動時にIndexedDBからメモ一覧を即時ロードする。
 * 初回起動（未シードかつ0件）の場合はサンプルメモを投入する。
 */
export async function loadInitialMemos(): Promise<{
  memos: Memo[];
  lastSyncedAt: string | null;
}> {
  let memos = await getAllMemos();
  const seeded = await getMetaValue(META_SEEDED_KEY);

  if (memos.length === 0 && !seeded) {
    const samples = createSampleMemos();
    await putMemosBulk(samples);
    await setMetaValue(META_SEEDED_KEY, '1');
    memos = sortMemosDesc(samples);
  }

  const lastSyncedAt = await getMetaValue(META_LAST_SYNCED_KEY);
  return { memos, lastSyncedAt };
}

export async function saveMemoLocally(memo: Memo): Promise<Memo> {
  await putMemo(memo);
  return memo;
}

export async function syncSingleMemoToDrive(
  memo: Memo,
  settings: SyncSettings
): Promise<{ saved: Memo; oldId: string }> {
  if (!isGasConfigured(settings)) {
    return { saved: memo, oldId: memo.id };
  }

  const remote = await gasSaveMemo(toCreds(settings), {
    id: memo.isRemote ? memo.id : undefined,
    title: memo.title,
    content: memo.content,
  });

  const saved: Memo = {
    id: remote.id,
    isRemote: true,
    title: remote.title,
    content: remote.content,
    updatedAt: remote.updatedAt,
    dirty: false,
  };

  await replaceMemoId(memo.id, saved);
  const nowIso = new Date().toISOString();
  await setMetaValue(META_LAST_SYNCED_KEY, nowIso);

  return { saved, oldId: memo.id };
}

export async function removeMemo(memo: Memo, settings: SyncSettings): Promise<void> {
  if (isGasConfigured(settings) && memo.isRemote) {
    await gasDeleteMemo(toCreds(settings), memo.id);
  }
  await deleteMemoById(memo.id);
}

/**
 * 手動同期・ログイン後フル同期:
 * 1. 未アップロードのローカル画像をDriveの images/ へ送信
 * 2. 未同期のローカル編集メモ (dirty) をDriveへ送信
 * 3. Driveフォルダ内の最新 .md 一覧を取得してIndexedDBへ反映
 */
export async function performFullSync(settings: SyncSettings): Promise<{
  memos: Memo[];
  folderName?: string;
  idRemap: Map<string, string>;
  syncedAt: string;
}> {
  if (!isGasConfigured(settings)) {
    const localMemos = await getAllMemos();
    return {
      memos: localMemos,
      idRemap: new Map(),
      syncedAt: new Date().toISOString(),
    };
  }

  const creds = toCreds(settings);

  // 未アップロード画像があれば先にDriveへ同期
  const pendingImages = await getPendingUploadImages();
  for (const img of pendingImages) {
    try {
      await uploadCachedImageToDrive(img, settings);
    } catch {
      // 個別画像の失敗でメモ同期全体を止めない
    }
  }

  const idRemap = new Map<string, string>();
  const currentLocal = await getAllMemos();

  const dirtyMemos = currentLocal.filter((m) => m.dirty);
  for (const memo of dirtyMemos) {
    const remote = await gasSaveMemo(creds, {
      id: memo.isRemote ? memo.id : undefined,
      title: memo.title,
      content: memo.content,
    });

    const syncedMemo: Memo = {
      id: remote.id,
      isRemote: true,
      title: remote.title,
      content: remote.content,
      updatedAt: remote.updatedAt,
      dirty: false,
    };

    if (memo.id !== remote.id) {
      idRemap.set(memo.id, remote.id);
    }
    await replaceMemoId(memo.id, syncedMemo);
  }

  const { folderName, memos: remoteList } = await gasListMemos(creds);
  const remoteIds = new Set(remoteList.map((r) => r.id));

  const refreshedLocal = await getAllMemos();
  for (const local of refreshedLocal) {
    const isUneditedSample = local.id.startsWith('local_sample_') && !local.dirty;
    if ((local.isRemote && !remoteIds.has(local.id)) || isUneditedSample) {
      await deleteMemoById(local.id);
    }
  }

  const normalizedRemotes: Memo[] = remoteList.map((r) => ({
    id: r.id,
    isRemote: true,
    title: r.title,
    content: r.content,
    updatedAt: r.updatedAt,
    dirty: false,
  }));

  await putMemosBulk(normalizedRemotes);
  const syncedAt = new Date().toISOString();
  await setMetaValue(META_LAST_SYNCED_KEY, syncedAt);

  const finalMemos = await getAllMemos();
  return {
    memos: finalMemos,
    folderName,
    idRemap,
    syncedAt,
  };
}
