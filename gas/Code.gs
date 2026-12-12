/**
 * Folio — Google Drive保存型 Markdownメモアプリ用 GAS Webアプリ API（認証・画像対応版）
 *
 * 【必須セットアップ】
 * Apps Script エディタの「プロジェクトの設定（歯車アイコン）」→「スクリプト プロパティ」に
 * 以下のプロパティを追加してください:
 *   - キー: APP_PASSCODE
 *   - 値:   任意のログイン用パスコード（例: 英数字12文字以上を推奨）
 *
 * 【オプション設定（スクリプト プロパティ）】
 *   - キー: DEFAULT_FOLDER_ID  … 保存先フォルダID（未設定時は下の定数を使用）
 *   - キー: LOCK_TO_DEFAULT_FOLDER … "true" にするとデフォルトフォルダ以外の操作を禁止
 *
 * 【通信仕様（CORSプリフライト回避）】
 * フロントエンドからは POST + Content-Type: text/plain;charset=utf-8 でJSON文字列を送信します。
 *
 * 対応アクション:
 * - verifyAuth:  { action: "verifyAuth",  passcode, folderId? }
 * - list:        { action: "list",        passcode, folderId? }
 * - save:        { action: "save",        passcode, folderId?, id?, title, content }
 * - delete:      { action: "delete",      passcode, folderId?, id }
 * - uploadImage: { action: "uploadImage", passcode, folderId?, fileName, mimeType, base64Data }
 * - getImage:    { action: "getImage",    passcode, folderId?, path?, name?, id? }
 * - listImages:  { action: "listImages",  passcode, folderId? }
 */

var FALLBACK_FOLDER_ID = '19Wc9o0BDu6ugqzVF-jhgEU8l3BoUOZfb';
var IMAGES_SUBFOLDER_NAME = 'images';
var MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12MB

/**
 * 疎通確認用エンドポイント（認証不要・機密情報は返さない）
 */
function doGet() {
  var configuredPasscode = getConfiguredPasscode();
  return createJsonResponse({
    ok: true,
    service: 'Folio DriveMemo GAS API',
    version: '2.0.0',
    authConfigured: Boolean(configuredPasscode),
    message: configuredPasscode
      ? 'APIは正常に稼働しています（パスコード認証有効）。'
      : 'APIは稼働していますが、スクリプトプロパティ APP_PASSCODE が未設定です。'
  });
}

/**
 * メインAPIエンドポイント
 * @param {GoogleAppsScript.Events.DoPost} e
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({
        ok: false,
        code: 'BAD_REQUEST',
        error: 'リクエストボディが空です。JSON文字列を送信してください。'
      });
    }

    var payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return createJsonResponse({
        ok: false,
        code: 'BAD_REQUEST',
        error: 'JSONの解析に失敗しました: ' + parseErr.message
      });
    }

    // 1. パスコード認証チェック
    var authCheck = verifyPasscode(payload.passcode);
    if (!authCheck.ok) {
      return createJsonResponse(authCheck);
    }

    var action = payload.action;
    if (!action) {
      return createJsonResponse({
        ok: false,
        code: 'BAD_REQUEST',
        error: 'action が指定されていません。'
      });
    }

    // 2. 保存先フォルダ解決
    var folderId = resolveFolderId(payload.folderId);
    if (!folderId) {
      return createJsonResponse({
        ok: false,
        code: 'BAD_REQUEST',
        error: 'folderId が指定されていません。'
      });
    }

    var folder;
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (folderErr) {
      return createJsonResponse({
        ok: false,
        code: 'FOLDER_ERROR',
        error: '指定されたフォルダにアクセスできません。フォルダIDと権限を確認してください。'
      });
    }

    switch (action) {
      case 'verifyAuth':
        return createJsonResponse(handleVerifyAuth(folder));
      case 'list':
        return createJsonResponse(handleList(folder));
      case 'save':
        return createJsonResponse(handleSave(folder, payload));
      case 'delete':
        return createJsonResponse(handleDelete(folder, payload));
      case 'uploadImage':
        return createJsonResponse(handleUploadImage(folder, payload));
      case 'getImage':
        return createJsonResponse(handleGetImage(folder, payload));
      case 'listImages':
        return createJsonResponse(handleListImages(folder));
      default:
        return createJsonResponse({
          ok: false,
          code: 'BAD_REQUEST',
          error: '未対応の action です: ' + action
        });
    }
  } catch (err) {
    return createJsonResponse({
      ok: false,
      code: 'SERVER_ERROR',
      error: 'サーバーエラーが発生しました: ' + (err && err.message ? err.message : String(err))
    });
  }
}

/**
 * スクリプトプロパティからパスコードを取得
 */
function getConfiguredPasscode() {
  var props = PropertiesService.getScriptProperties();
  var val = props.getProperty('APP_PASSCODE');
  return val ? String(val).trim() : '';
}

/**
 * パスコードを定数時間で検証する
 * @param {string} inputPasscode
 */
function verifyPasscode(inputPasscode) {
  var expected = getConfiguredPasscode();
  if (!expected) {
    return {
      ok: false,
      code: 'AUTH_NOT_CONFIGURED',
      error: 'GASのスクリプトプロパティに APP_PASSCODE が設定されていません。READMEの手順に従って設定してください。'
    };
  }

  var actual = typeof inputPasscode === 'string' ? inputPasscode.trim() : '';
  if (!actual || !constantTimeEqual(actual, expected)) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      error: 'パスコードが正しくありません。'
    };
  }

  return { ok: true };
}

/**
 * タイミング攻撃を避ける定数時間文字列比較
 */
function constantTimeEqual(a, b) {
  var len = Math.max(a.length, b.length);
  var diff = a.length ^ b.length;
  for (var i = 0; i < len; i++) {
    var ca = i < a.length ? a.charCodeAt(i) : 0;
    var cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * 対象フォルダIDを決定（LOCK_TO_DEFAULT_FOLDER=true の場合は固定フォルダのみ許可）
 */
function resolveFolderId(requestedFolderId) {
  var props = PropertiesService.getScriptProperties();
  var defaultId = (props.getProperty('DEFAULT_FOLDER_ID') || FALLBACK_FOLDER_ID).trim();
  var lockToDefault = (props.getProperty('LOCK_TO_DEFAULT_FOLDER') || '').toLowerCase() === 'true';

  if (lockToDefault) {
    return defaultId;
  }

  var req = typeof requestedFolderId === 'string' ? requestedFolderId.trim() : '';
  return req || defaultId;
}

/**
 * ログイン＆フォルダ接続検証
 */
function handleVerifyAuth(folder) {
  var files = folder.getFiles();
  var mdCount = 0;
  while (files.hasNext()) {
    var f = files.next();
    if (!f.isTrashed() && /\.md$/i.test(f.getName())) {
      mdCount++;
    }
  }
  return {
    ok: true,
    folderId: folder.getId(),
    folderName: folder.getName(),
    memoCount: mdCount
  };
}

/**
 * 指定フォルダ直下の全 .md ファイルを取得する
 */
function handleList(folder) {
  var files = folder.getFiles();
  var memos = [];

  while (files.hasNext()) {
    var file = files.next();
    if (file.isTrashed()) continue;
    if (!/\.md$/i.test(file.getName())) continue;
    memos.push(serializeFile(file));
  }

  memos.sort(function (a, b) {
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  return {
    ok: true,
    folderName: folder.getName(),
    memos: memos
  };
}

/**
 * メモを新規作成または上書き保存する
 */
function handleSave(folder, payload) {
  var rawTitle = typeof payload.title === 'string' ? payload.title : '';
  var content = typeof payload.content === 'string' ? payload.content : '';
  var fileId = typeof payload.id === 'string' ? payload.id.trim() : '';

  var safeTitle = sanitizeTitle(rawTitle);
  var fileName = safeTitle + '.md';
  var file = null;

  if (fileId) {
    try {
      var existing = DriveApp.getFileById(fileId);
      if (existing && !existing.isTrashed() && isFileInFolder(existing, folder.getId())) {
        file = existing;
      }
    } catch (e) {
      file = null;
    }
  }

  if (file) {
    if (file.getName() !== fileName) {
      file.setName(fileName);
    }
    file.setContent(content);
  } else {
    file = folder.createFile(fileName, content, MimeType.PLAIN_TEXT);
  }

  return {
    ok: true,
    memo: serializeFile(file)
  };
}

/**
 * 指定IDの .md ファイルをゴミ箱へ移動する
 */
function handleDelete(folder, payload) {
  var fileId = typeof payload.id === 'string' ? payload.id.trim() : '';
  if (!fileId) {
    return {
      ok: false,
      code: 'BAD_REQUEST',
      error: '削除対象の id が指定されていません。'
    };
  }

  try {
    var file = DriveApp.getFileById(fileId);
    if (!isFileInFolder(file, folder.getId())) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        error: '指定されたファイルは対象フォルダ内に存在しません。'
      };
    }
    file.setTrashed(true);
    return {
      ok: true,
      id: fileId
    };
  } catch (err) {
    return {
      ok: false,
      code: 'DELETE_ERROR',
      error: 'ファイルの削除に失敗しました: ' + (err && err.message ? err.message : String(err))
    };
  }
}

/**
 * images/ サブフォルダを取得（なければ自動作成）
 */
function getOrCreateImagesFolder(parentFolder) {
  var folders = parentFolder.getFoldersByName(IMAGES_SUBFOLDER_NAME);
  while (folders.hasNext()) {
    var sub = folders.next();
    if (!sub.isTrashed()) {
      return sub;
    }
  }
  return parentFolder.createFolder(IMAGES_SUBFOLDER_NAME);
}

/**
 * images/ サブフォルダを取得（作成しない）
 */
function findImagesFolder(parentFolder) {
  var folders = parentFolder.getFoldersByName(IMAGES_SUBFOLDER_NAME);
  while (folders.hasNext()) {
    var sub = folders.next();
    if (!sub.isTrashed()) {
      return sub;
    }
  }
  return null;
}

/**
 * 画像を Base64 で受け取り、指定フォルダ直下の images/ に保存する
 */
function handleUploadImage(folder, payload) {
  var base64Data = typeof payload.base64Data === 'string' ? payload.base64Data : '';
  var mimeType = typeof payload.mimeType === 'string' && payload.mimeType.indexOf('image/') === 0
    ? payload.mimeType
    : 'image/webp';
  var rawName = typeof payload.fileName === 'string' ? payload.fileName : '';

  if (!base64Data) {
    return {
      ok: false,
      code: 'BAD_REQUEST',
      error: '画像データ (base64Data) が空です。'
    };
  }

  // data:image/...;base64, プレフィックスが含まれている場合は除去
  var commaIdx = base64Data.indexOf(',');
  var cleanBase64 = commaIdx !== -1 ? base64Data.slice(commaIdx + 1) : base64Data;

  var bytes = Utilities.base64Decode(cleanBase64);
  if (bytes.length > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      code: 'PAYLOAD_TOO_LARGE',
      error: '画像サイズが大きすぎます（上限 12MB）。'
    };
  }

  var safeName = sanitizeImageFileName(rawName, mimeType);
  var imagesFolder = getOrCreateImagesFolder(folder);
  var blob = Utilities.newBlob(bytes, mimeType, safeName);
  var file = imagesFolder.createFile(blob);

  return {
    ok: true,
    image: {
      id: file.getId(),
      name: file.getName(),
      path: IMAGES_SUBFOLDER_NAME + '/' + file.getName(),
      mimeType: file.getMimeType(),
      size: file.getSize(),
      updatedAt: file.getLastUpdated().toISOString()
    }
  };
}

/**
 * images/ フォルダ（または直下）から指定画像を取得し Base64 で返却する
 */
function handleGetImage(folder, payload) {
  var fileId = typeof payload.id === 'string' ? payload.id.trim() : '';
  var rawPath = typeof payload.path === 'string' ? payload.path.trim() : '';
  var rawName = typeof payload.name === 'string' ? payload.name.trim() : '';

  var targetName = rawName || rawPath.replace(/^\.?\//, '').replace(/^images\//i, '').replace(/^attachments\//i, '');
  var imagesFolder = findImagesFolder(folder);
  var file = null;

  if (fileId) {
    try {
      var candidate = DriveApp.getFileById(fileId);
      if (
        candidate &&
        !candidate.isTrashed() &&
        (isFileInFolder(candidate, folder.getId()) ||
          (imagesFolder && isFileInFolder(candidate, imagesFolder.getId())))
      ) {
        file = candidate;
      }
    } catch (e) {
      file = null;
    }
  }

  if (!file && targetName && imagesFolder) {
    var iter = imagesFolder.getFilesByName(targetName);
    while (iter.hasNext()) {
      var f = iter.next();
      if (!f.isTrashed()) {
        file = f;
        break;
      }
    }
  }

  // images/ に見つからない場合はフォルダ直下もフォールバック検索（Obsidian ![[image.png]] 互換）
  if (!file && targetName) {
    var rootIter = folder.getFilesByName(targetName);
    while (rootIter.hasNext()) {
      var rf = rootIter.next();
      if (!rf.isTrashed()) {
        file = rf;
        break;
      }
    }
  }

  if (!file) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      error: '指定された画像が見つかりませんでした: ' + (targetName || fileId)
    };
  }

  var blob = file.getBlob();
  var encoded = Utilities.base64Encode(blob.getBytes());

  return {
    ok: true,
    image: {
      id: file.getId(),
      name: file.getName(),
      path: IMAGES_SUBFOLDER_NAME + '/' + file.getName(),
      mimeType: blob.getContentType() || file.getMimeType() || 'image/jpeg',
      size: file.getSize(),
      base64Data: encoded
    }
  };
}

/**
 * images/ フォルダ内の画像一覧（メタデータのみ）を返す
 */
function handleListImages(folder) {
  var imagesFolder = findImagesFolder(folder);
  if (!imagesFolder) {
    return { ok: true, images: [] };
  }

  var files = imagesFolder.getFiles();
  var images = [];
  while (files.hasNext()) {
    var file = files.next();
    if (file.isTrashed()) continue;
    images.push({
      id: file.getId(),
      name: file.getName(),
      path: IMAGES_SUBFOLDER_NAME + '/' + file.getName(),
      mimeType: file.getMimeType(),
      size: file.getSize(),
      updatedAt: file.getLastUpdated().toISOString()
    });
  }

  return {
    ok: true,
    images: images
  };
}

function serializeFile(file) {
  var name = file.getName();
  var title = name.replace(/\.md$/i, '');
  var content = '';
  try {
    content = file.getBlob().getDataAsString('UTF-8');
  } catch (e) {
    content = '';
  }

  return {
    id: file.getId(),
    title: title,
    content: content,
    updatedAt: file.getLastUpdated().toISOString()
  };
}

function isFileInFolder(file, targetFolderId) {
  var parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === targetFolderId) {
      return true;
    }
  }
  return false;
}

function sanitizeTitle(title) {
  var cleaned = (title || '')
    .replace(/\.md$/i, '')
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return '無題のメモ';
  }
  return cleaned.slice(0, 120);
}

function sanitizeImageFileName(fileName, mimeType) {
  var extMap = {
    'image/webp': '.webp',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif'
  };
  var fallbackExt = extMap[mimeType] || '.webp';
  var cleaned = (fileName || '')
    .replace(/^.*\//, '')
    .replace(/[\\/:*?"<>|\r\n\t\s]+/g, '_')
    .replace(/[^A-Za-z0-9._\-\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/g, '');

  if (!cleaned) {
    var stamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd_HHmmss');
    return 'img_' + stamp + '_' + Math.floor(Math.random() * 10000) + fallbackExt;
  }

  if (!/\.(webp|jpe?g|png|gif)$/i.test(cleaned)) {
    cleaned += fallbackExt;
  }
  return cleaned.slice(0, 120);
}

function createJsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
