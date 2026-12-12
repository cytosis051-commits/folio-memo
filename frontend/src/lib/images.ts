import type { StoredImage, SyncSettings } from '../types/memo';
import { getCachedImage, putCachedImage } from './db';
import { gasGetImage, gasUploadImage } from './gasApi';
import { isGasConfigured } from './settings';

/** 医学図解・写真向けバランス設定: 長辺最大 1600px、鮮明さを保ちつつ高速軽量化 */
const MAX_IMAGE_DIMENSION = 1600;
const OUTPUT_QUALITY = 0.85;

/**
 * 画像パスを `images/<filename>` 形式に正規化する
 */
export function normalizeImagePath(rawPath: string): string {
  const clean = rawPath
    .trim()
    .replace(/^\.?\//, '')
    .replace(/^attachments\//i, 'images/');
  if (/^images\//i.test(clean)) {
    return `images/${clean.slice(7)}`;
  }
  return `images/${clean}`;
}

function generateImageFileName(originalName: string, ext: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rand = Math.random().toString(36).slice(2, 6);

  const base = originalName
    .replace(/\.[^.]+$/, '')
    .replace(/[^A-Za-z0-9_\-\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);

  return base ? `img_${stamp}_${base}_${rand}.${ext}` : `img_${stamp}_${rand}.${ext}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('画像データの読み込みに失敗しました'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64Data: string, mimeType: string): Blob {
  const clean = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const binary = window.atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'image/webp' });
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像ファイルを開けませんでした'));
    };
    img.src = url;
  });
}

/**
 * 医学図解・写真向け最適化:
 * - 長辺が 1600px 超の場合は比率維持でリサイズ（小さい画像は拡大しない）
 * - WebP（非対応なら JPEG）品質 0.85 で鮮明さと容量を両立
 */
export async function optimizeImageForNote(file: File): Promise<{
  blob: Blob;
  mimeType: string;
  fileName: string;
  altText: string;
}> {
  const rawAlt = file.name
    .replace(/\.[^.]+$/, '')
    .replace(/[\[\]()]/g, '')
    .trim();
  const altText = rawAlt && rawAlt.toLowerCase() !== 'image' ? rawAlt : '画像';

  // GIFアニメーションは変換せずそのまま保持
  if (file.type === 'image/gif') {
    return {
      blob: file,
      mimeType: 'image/gif',
      fileName: generateImageFileName(file.name, 'gif'),
      altText,
    };
  }

  try {
    const img = await loadImageElement(file);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;

    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(srcWidth, srcHeight, 1));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvasコンテキスト取得不可');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const tryEncode = (type: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), type, quality));

    let outBlob = await tryEncode('image/webp', OUTPUT_QUALITY);
    let outMime = 'image/webp';
    let outExt = 'webp';

    // Safari旧環境などでWebPエンコード不可ならJPEGへフォールバック
    if (!outBlob || outBlob.type !== 'image/webp') {
      outBlob = await tryEncode('image/jpeg', OUTPUT_QUALITY);
      outMime = 'image/jpeg';
      outExt = 'jpg';
    }

    if (!outBlob) {
      throw new Error('画像圧縮に失敗しました');
    }

    // すでに小さく変換後の方が大きくなってしまった場合は元ファイルを採用
    if (scale === 1 && outBlob.size >= file.size && file.type.startsWith('image/')) {
      const origExt = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : 'webp';
      return {
        blob: file,
        mimeType: file.type,
        fileName: generateImageFileName(file.name, origExt),
        altText,
      };
    }

    return {
      blob: outBlob,
      mimeType: outMime,
      fileName: generateImageFileName(file.name, outExt),
      altText,
    };
  } catch {
    // SVG等Canvas変換不可の画像はそのまま保存
    const fallbackExt = file.name.split('.').pop()?.toLowerCase() || 'png';
    return {
      blob: file,
      mimeType: file.type || 'image/png',
      fileName: generateImageFileName(file.name, fallbackExt),
      altText,
    };
  }
}

/**
 * 画像を最適化してIndexedDBへ即時保存し、GAS連携中であればGoogle Driveの images/ へアップロードする
 */
export async function saveAndUploadImage(
  file: File,
  settings: SyncSettings
): Promise<{ stored: StoredImage; altText: string; uploadedToDrive: boolean }> {
  const { blob, mimeType, fileName, altText } = await optimizeImageForNote(file);
  const path = normalizeImagePath(fileName);

  const localRecord: StoredImage = {
    path,
    name: fileName,
    mimeType,
    blob,
    driveId: null,
    uploaded: false,
    createdAt: new Date().toISOString(),
  };

  // 先にIndexedDBへキャッシュ（オフラインでも即座にプレビュー表示可能）
  await putCachedImage(localRecord);

  if (!isGasConfigured(settings)) {
    return { stored: localRecord, altText, uploadedToDrive: false };
  }

  const base64Data = await blobToBase64(blob);
  const remote = await gasUploadImage(
    {
      gasUrl: settings.gasUrl,
      folderId: settings.folderId,
      passcode: settings.passcode,
    },
    {
      fileName,
      mimeType,
      base64Data,
    }
  );

  const syncedRecord: StoredImage = {
    ...localRecord,
    path: normalizeImagePath(remote.path || fileName),
    name: remote.name || fileName,
    driveId: remote.id,
    uploaded: true,
  };
  await putCachedImage(syncedRecord);

  return { stored: syncedRecord, altText, uploadedToDrive: true };
}

/**
 * 未アップロードのローカル画像をGoogle Driveへ同期する
 */
export async function uploadCachedImageToDrive(
  image: StoredImage,
  settings: SyncSettings
): Promise<StoredImage> {
  const base64Data = await blobToBase64(image.blob);
  const remote = await gasUploadImage(
    {
      gasUrl: settings.gasUrl,
      folderId: settings.folderId,
      passcode: settings.passcode,
    },
    {
      fileName: image.name,
      mimeType: image.mimeType,
      base64Data,
    }
  );

  const updated: StoredImage = {
    ...image,
    driveId: remote.id,
    uploaded: true,
  };
  await putCachedImage(updated);
  return updated;
}

const inflightFetches = new Map<string, Promise<Blob | null>>();

/**
 * 相対パス（例: `images/xxx.webp`）の画像BlobをIndexedDBから取得。
 * キャッシュになくGAS連携中ならDriveから取得してIndexedDBへキャッシュする。
 */
export async function resolveImageBlob(
  rawPath: string,
  settings: SyncSettings
): Promise<Blob | null> {
  const normalizedPath = normalizeImagePath(rawPath);

  const cached = await getCachedImage(normalizedPath);
  if (cached?.blob) {
    return cached.blob;
  }

  if (!isGasConfigured(settings)) {
    return null;
  }

  const existingPromise = inflightFetches.get(normalizedPath);
  if (existingPromise) {
    return existingPromise;
  }

  const fetchPromise = (async () => {
    try {
      const remote = await gasGetImage(
        {
          gasUrl: settings.gasUrl,
          folderId: settings.folderId,
          passcode: settings.passcode,
        },
        normalizedPath
      );

      const blob = base64ToBlob(remote.base64Data, remote.mimeType);
      await putCachedImage({
        path: normalizedPath,
        name: remote.name,
        mimeType: remote.mimeType,
        blob,
        driveId: remote.id,
        uploaded: true,
        createdAt: new Date().toISOString(),
      });
      return blob;
    } catch {
      return null;
    } finally {
      inflightFetches.delete(normalizedPath);
    }
  })();

  inflightFetches.set(normalizedPath, fetchPromise);
  return fetchPromise;
}
