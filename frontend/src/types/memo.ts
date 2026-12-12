export interface Memo {
  /** IndexedDB主キー（Google Drive同期後はDriveファイルID、未同期の新規メモは local_...） */
  id: string;
  /** Google Drive上に存在するファイルかどうか */
  isRemote: boolean;
  /** メモタイトル（Drive上のファイル名は `<title>.md`） */
  title: string;
  /** Markdown本文（階層指定時は先頭に YAML frontmatter `folder: ...` を保持） */
  content: string;
  /** 最終更新日時（ISO 8601） */
  updatedAt: string;
  /** ローカルに未同期の変更があるか */
  dirty: boolean;
}

export interface StoredImage {
  /** 正規化された相対パス（例: `images/img_20261212_abc1.webp`） */
  path: string;
  /** ファイル名（例: `img_20261212_abc1.webp`） */
  name: string;
  /** MIMEタイプ */
  mimeType: string;
  /** 画像バイナリ（IndexedDBへローカルキャッシュ） */
  blob: Blob;
  /** Google DriveファイルID（アップロード済みの場合） */
  driveId: string | null;
  /** Google Driveへアップロード済みか */
  uploaded: boolean;
  /** 作成日時（ISO 8601） */
  createdAt: string;
}

export interface SyncSettings {
  gasUrl: string;
  folderId: string;
  folderName: string;
  passcode: string;
  /** 明示的にローカル（オフライン）モードを選んだ場合はtrue */
  useLocalMode: boolean;
}

export type SyncStatusKind = 'local' | 'idle' | 'syncing' | 'synced' | 'error';

export interface SyncState {
  status: SyncStatusKind;
  message: string;
  lastSyncedAt: string | null;
}

export interface RemoteMemoDTO {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}

export interface RemoteImageMetaDTO {
  id: string;
  name: string;
  path: string;
  mimeType: string;
  size: number;
  updatedAt?: string;
}

export interface RemoteImagePayloadDTO extends RemoteImageMetaDTO {
  base64Data: string;
}

export interface MemoSearchResult {
  memo: Memo;
  folder: string;
  tags: string[];
  snippet: string;
  score: number;
}

export interface FolderTreeNode {
  name: string;
  path: string;
  depth: number;
  directCount: number;
  totalCount: number;
  children: FolderTreeNode[];
}
