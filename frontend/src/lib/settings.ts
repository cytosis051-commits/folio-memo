import type { SyncSettings } from '../types/memo';

const STORAGE_KEY = 'folio_memo_settings_v2';
const LEGACY_STORAGE_KEY = 'folio_memo_settings_v1';
const CUSTOM_FOLDERS_KEY = 'folio_custom_folders_v1';

/** デフォルト保存先: 医学ノート フォルダ */
export const DEFAULT_FOLDER_ID =
  (import.meta.env.VITE_DEFAULT_FOLDER_ID as string | undefined)?.trim() ||
  '19Wc9o0BDu6ugqzVF-jhgEU8l3BoUOZfb';

export const DEFAULT_FOLDER_NAME = '医学ノート';

export const DEFAULT_GAS_URL =
  (import.meta.env.VITE_DEFAULT_GAS_URL as string | undefined)?.trim() || '';

const DEFAULT_SETTINGS: SyncSettings = {
  gasUrl: DEFAULT_GAS_URL,
  folderId: DEFAULT_FOLDER_ID,
  folderName: DEFAULT_FOLDER_NAME,
  passcode: '',
  useLocalMode: !DEFAULT_GAS_URL,
};

/**
 * Google DriveのフォルダURLまたはフォルダID文字列からフォルダIDを抽出する
 */
export function extractFolderId(rawInput: string): { id: string; extractedFromUrl: boolean } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { id: '', extractedFromUrl: false };
  }

  const folderPathMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderPathMatch) {
    return { id: folderPathMatch[1], extractedFromUrl: true };
  }

  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryIdMatch) {
    return { id: queryIdMatch[1], extractedFromUrl: true };
  }

  return { id: trimmed, extractedFromUrl: false };
}

export function loadSettings(): SyncSettings {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };

    const parsed = JSON.parse(raw) as Partial<SyncSettings>;
    const gasUrl =
      typeof parsed.gasUrl === 'string' && parsed.gasUrl.trim()
        ? parsed.gasUrl.trim()
        : DEFAULT_GAS_URL;
    const folderId =
      typeof parsed.folderId === 'string' && parsed.folderId.trim()
        ? parsed.folderId.trim()
        : DEFAULT_FOLDER_ID;
    const passcode = typeof parsed.passcode === 'string' ? parsed.passcode : '';
    const useLocalMode =
      typeof parsed.useLocalMode === 'boolean' ? parsed.useLocalMode : !gasUrl;

    return {
      gasUrl,
      folderId,
      folderName:
        typeof parsed.folderName === 'string' && parsed.folderName.trim()
          ? parsed.folderName.trim()
          : folderId === DEFAULT_FOLDER_ID
            ? DEFAULT_FOLDER_NAME
            : 'Google Drive フォルダ',
      passcode,
      useLocalMode,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: SyncSettings): SyncSettings {
  const normalizedFolderId = extractFolderId(settings.folderId).id || DEFAULT_FOLDER_ID;
  const normalized: SyncSettings = {
    gasUrl: settings.gasUrl.trim(),
    folderId: normalizedFolderId,
    folderName:
      settings.folderName.trim() ||
      (normalizedFolderId === DEFAULT_FOLDER_ID ? DEFAULT_FOLDER_NAME : 'Google Drive フォルダ'),
    passcode: settings.passcode,
    useLocalMode: settings.useLocalMode,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ストレージ制限時はメモリ上のみ反映
  }
  return normalized;
}

export function loadCustomFolders(): string[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCustomFolders(folders: string[]): void {
  try {
    window.localStorage.setItem(CUSTOM_FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // ignore storage errors
  }
}

export function isGasConfigured(settings: SyncSettings): boolean {
  return Boolean(
    !settings.useLocalMode &&
      settings.gasUrl.trim() &&
      settings.folderId.trim() &&
      settings.passcode.trim()
  );
}

export function needsLogin(settings: SyncSettings): boolean {
  return Boolean(!settings.useLocalMode && settings.gasUrl.trim() && !settings.passcode.trim());
}
