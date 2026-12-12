import type {
  RemoteImageMetaDTO,
  RemoteImagePayloadDTO,
  RemoteMemoDTO,
} from '../types/memo';

interface GasBaseResponse {
  ok: boolean;
  code?: string;
  error?: string;
}

interface GasVerifyResponse extends GasBaseResponse {
  folderId?: string;
  folderName?: string;
  memoCount?: number;
}

interface GasListResponse extends GasBaseResponse {
  folderName?: string;
  memos?: RemoteMemoDTO[];
}

interface GasSaveResponse extends GasBaseResponse {
  memo?: RemoteMemoDTO;
}

interface GasDeleteResponse extends GasBaseResponse {
  id?: string;
}

interface GasUploadImageResponse extends GasBaseResponse {
  image?: RemoteImageMetaDTO;
}

interface GasGetImageResponse extends GasBaseResponse {
  image?: RemoteImagePayloadDTO;
}

export class GasApiError extends Error {
  code: string;

  constructor(message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'GasApiError';
    this.code = code;
  }
}

export function isAuthError(err: unknown): boolean {
  return err instanceof GasApiError && (err.code === 'UNAUTHORIZED' || err.code === 'AUTH_NOT_CONFIGURED');
}

export interface GasCredentials {
  gasUrl: string;
  folderId: string;
  passcode: string;
}

/**
 * GAS Webアプリへ POST リクエストを送信する。
 * CORSプリフライト (OPTIONS) を発生させないため、Content-Type は必ず
 * `text/plain;charset=utf-8` として JSON 文字列を送信する。
 */
async function postToGas<T extends GasBaseResponse>(
  creds: GasCredentials,
  payload: Record<string, unknown>
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(creds.gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        ...payload,
        folderId: creds.folderId,
        passcode: creds.passcode,
      }),
      redirect: 'follow',
    });
  } catch (err) {
    throw new GasApiError(
      `GASへの通信に失敗しました。URL・ネットワーク接続・Webアプリ公開設定を確認してください (${
        err instanceof Error ? err.message : String(err)
      })`,
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    throw new GasApiError(`GAS APIエラー (HTTP ${response.status})`, `HTTP_${response.status}`);
  }

  const rawText = await response.text();
  let data: T;
  try {
    data = JSON.parse(rawText) as T;
  } catch {
    throw new GasApiError(
      'GASからJSON以外の応答が返りました。デプロイ時のアクセス権限が「全員」になっているか確認してください。',
      'INVALID_JSON'
    );
  }

  if (!data.ok) {
    throw new GasApiError(
      data.error || 'GAS側で処理に失敗しました。',
      data.code || 'API_ERROR'
    );
  }

  return data;
}

export async function gasVerifyAuth(creds: GasCredentials): Promise<{
  folderId: string;
  folderName: string;
  memoCount: number;
}> {
  const res = await postToGas<GasVerifyResponse>(creds, {
    action: 'verifyAuth',
  });
  return {
    folderId: res.folderId || creds.folderId,
    folderName: res.folderName || 'Google Drive フォルダ',
    memoCount: typeof res.memoCount === 'number' ? res.memoCount : 0,
  };
}

export async function gasListMemos(creds: GasCredentials): Promise<{
  folderName?: string;
  memos: RemoteMemoDTO[];
}> {
  const res = await postToGas<GasListResponse>(creds, {
    action: 'list',
  });
  return {
    folderName: res.folderName,
    memos: Array.isArray(res.memos) ? res.memos : [],
  };
}

export async function gasSaveMemo(
  creds: GasCredentials,
  memo: { id?: string; title: string; content: string }
): Promise<RemoteMemoDTO> {
  const payload: Record<string, unknown> = {
    action: 'save',
    title: memo.title,
    content: memo.content,
  };
  if (memo.id) {
    payload.id = memo.id;
  }

  const res = await postToGas<GasSaveResponse>(creds, payload);
  if (!res.memo) {
    throw new GasApiError('保存後のメモデータがGASから返却されませんでした。');
  }
  return res.memo;
}

export async function gasDeleteMemo(creds: GasCredentials, id: string): Promise<void> {
  await postToGas<GasDeleteResponse>(creds, {
    action: 'delete',
    id,
  });
}

export async function gasUploadImage(
  creds: GasCredentials,
  input: { fileName: string; mimeType: string; base64Data: string }
): Promise<RemoteImageMetaDTO> {
  const res = await postToGas<GasUploadImageResponse>(creds, {
    action: 'uploadImage',
    fileName: input.fileName,
    mimeType: input.mimeType,
    base64Data: input.base64Data,
  });
  if (!res.image) {
    throw new GasApiError('アップロード後の画像情報がGASから返却されませんでした。');
  }
  return res.image;
}

export async function gasGetImage(
  creds: GasCredentials,
  path: string
): Promise<RemoteImagePayloadDTO> {
  const res = await postToGas<GasGetImageResponse>(creds, {
    action: 'getImage',
    path,
  });
  if (!res.image || !res.image.base64Data) {
    throw new GasApiError('画像データを取得できませんでした。');
  }
  return res.image;
}
