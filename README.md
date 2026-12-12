# Folio — Google Drive保存型 Markdownメモアプリ（医学ノート対応版）

Obsidian のように使える、自分専用の軽量 Markdown メモアプリ（PWA）です。  
全メモと画像をブラウザ内の `IndexedDB` にキャッシュして通信待ちなしで全文検索・表示しつつ、**パスコード認証付き Google Apps Script（GAS）** 経由で Google Drive の **「医学ノート」** フォルダ直下の `.md` ファイルと `images/` サブフォルダを自動同期します。

---

## 主な機能

- **Obsidian 風のメモ体験**
  - Markdown（`.md`）の作成・編集・削除・リアルタイムプレビュー
  - **レスポンシブ表示**: PC幅では「左エディタ／右プレビュー」の左右分割、iPhone幅では「閲覧／編集」切替表示
  - `[[メモタイトル]]` による内部リンク（クリックで該当メモへ移動、未作成なら自動で新規作成）＆バックリンク表示
  - 本文中の `#タグ` を自動抽出し、タグチップからワンタップ絞り込み
- **医学図解・写真向け 画像保存 & 拡大ビューア**
  - エディタの **「画像」ボタン**（iPhone写真ライブラリ／カメラ対応）、**スクショ貼り付け（`Cmd/Ctrl + V`）**、**ドラッグ＆ドロップ** から画像を挿入
  - 長辺 **1600px**・高品質 WebP（非対応時は JPEG）に自動最適化し、Drive フォルダ直下の `images/` へ保存
  - 標準 Markdown `![図の説明](images/...)` と Obsidian 形式 `![[画像名]]` の両方を認識
  - `IndexedDB` にバイナリキャッシュするため iPhone Safari の Cookie 制限を受けずオフラインでも高速表示
  - プレビュー画像をタップ／クリックすると全画面 **拡大ライトボックス（ズーム切替対応）** で細部を確認可能
- **パスコード認証（ログイン／ロック機能）**
  - GAS のスクリプトプロパティ `APP_PASSCODE` によるサーバーサイド認証（定数時間比較）
  - 認証済みセッションは端末に保持（iPhone PWA でも都度ログイン不要）、共有 PC 向けにワンタップ **ログアウト／ロック** ボタンを搭載
- **iPhone 特化のサクサク検索 & PWA 対応**
  - 起動直後から画面最上部の検索バーでタイトル・本文・タグをリアルタイム全文検索
  - `manifest.json`・`apple-touch-icon`・軽量 Service Worker 対応（iPhone Safari「ホーム画面に追加」対応）

---

## ディレクトリ構成

```text
.
├── frontend/              # Vite + React + TypeScript フロントエンド（静的ビルド対応）
│   ├── .env.example       # 公開時のデフォルト GAS URL / フォルダID 環境変数テンプレート
│   ├── public/            # manifest.json / sw.js / PWAアイコン
│   └── src/
│       ├── components/    # LoginScreen / Sidebar / EditorPane / PreviewPane / ImageLightbox / SettingsModal
│       └── lib/           # db.ts (IndexedDB v2) / gasApi.ts / images.ts / markdown.ts / sync.ts / settings.ts
├── gas/
│   └── Code.gs            # パスコード認証・.md操作・images/画像保存/取得対応 GAS API
└── README.md
```

---

## 1. GAS（Google Apps Script）のデプロイ＆パスコード設定手順

1. [Google Apps Script](https://script.google.com/) を開き、**「新しいプロジェクト」** を作成します（例: `Folio 医学ノート API`）。
2. エディタの既存コードをすべて消し、[`gas/Code.gs`](./gas/Code.gs) の内容をそのまま貼り付けて保存します（`Ctrl + S` / `Cmd + S`）。
   - ※ 保存先デフォルトフォルダには **「医学ノート」**（`19Wc9o0BDu6ugqzVF-jhgEU8l3BoUOZfb`）が設定済みです。
3. **パスコードを設定（必須）**:
   - Apps Script 左メニューの **「プロジェクトの設定（歯車アイコン）」** を開きます。
   - 下部の **「スクリプト プロパティ」 → 「スクリプト プロパティを追加」** をクリックし、以下を登録します。
     - **プロパティ**: `APP_PASSCODE`
     - **値**: 自分だけが知る任意のパスコード（例: 英数字・記号を含む12文字以上を推奨）
   - （任意・セキュリティ強化）別フォルダへのアクセスを完全に禁止したい場合は以下も追加できます：
     - **プロパティ**: `LOCK_TO_DEFAULT_FOLDER` / **値**: `true`
   - **「スクリプト プロパティを保存」** をクリックします。
4. **ウェブアプリとしてデプロイ**:
   - 画面右上の **「デプロイ」 → 「新しいデプロイ」** をクリックします。
   - 種類の選択（歯車アイコン）から **「ウェブアプリ」** を選び、以下を設定します。
     - **説明**: 任意（例: `v2 auth & images`）
     - **次のユーザーとして実行**: **自分**
     - **アクセスできるユーザー**: **全員**
       > ※ ウェブアプリ自体は「全員」公開にしますが、`doPost` の先頭で `APP_PASSCODE` による認証を強制しているため、パスコードを知らない第三者は一切アクセスできません。
   - **「デプロイ」** をクリックし、初回の Google Drive アクセス権限承認で許可します。
     （「このアプリは Google で確認されていません」が出た場合は **「詳細」 → 「（プロジェクト名）に移動」** から許可）
5. 発行された **ウェブアプリの URL**（`https://script.google.com/macros/s/.../exec`）をコピーします。
   - ブラウザで直接開き、`{"ok":true,...,"authConfigured":true}` と返れば準備完了です。

> **CORS 対策について**: GAS はプリフライトリクエスト（`OPTIONS`）非対応のため、フロントエンドは `Content-Type: text/plain;charset=utf-8` で JSON 文字列を POST 送信します。

---

## 2. アプリ側でのログイン・フォルダ設定手順

1. アプリ右上の **設定アイコン（歯車）**（またはログイン画面）を開きます。
2. 以下を入力します。
   - **GAS WebアプリのURL**: 手順1でコピーした URL
   - **Google Drive フォルダID**: デフォルトで **医学ノート**（`19Wc9o0BDu6ugqzVF-jhgEU8l3BoUOZfb`）が入力済みです（別のフォルダにしたい場合は URL をそのまま貼り付けても ID を自動抽出します）
   - **ログイン用パスコード**: 手順1で `APP_PASSCODE` に設定したパスコード
3. **「認証して同期」** をクリックすると、GAS 側でパスコードとフォルダ接続が検証され、同期が開始されます。

> **GitHub Pages / Vercel 公開時の便利設定**:  
> `frontend/.env.local`（または Vercel / GitHub Actions の環境変数）に `VITE_DEFAULT_GAS_URL` を設定してビルドしておくと、新しい端末や iPhone から開いたときに最初からログイン画面が表示され、**パスコードを入力するだけ**でログインできます（`VITE_DEFAULT_FOLDER_ID` はデフォルトで医学ノートに設定済み。**パスコード自体は環境変数に書かないでください**）。

---

## 3. ローカル起動と本番公開ビルド

```bash
cd frontend
npm install
npm run dev
```

本番用の静的ファイル（`frontend/dist/`）を出力する場合：

```bash
cd frontend
npm run build
```

`vite.config.ts` で `base: './'` を設定しているため、`frontend/dist/` は **GitHub Pages** でも **Vercel** でもそのまま公開できます。

---

## 4. iPhone でアプリのように使う（PWA）

1. 公開した URL（HTTPS）を **iPhone の Safari** で開きます。
2. 画面下部の **共有ボタン** → **「ホーム画面に追加」** をタップします。
3. ホーム画面の **Folio** アイコンから起動して初回パスコードを入力すれば、次回以降はログイン状態を維持したままアドレスバーなしのネイティブ感覚で使えます。
4. 編集画面下部の **「画像」** ボタンから、iPhone のカメラ撮影や写真ライブラリの画像をそのままノートへ挿入できます。

---

## GAS API 仕様（参考）

エンドポイント: GAS ウェブアプリ URL（`POST` / `Content-Type: text/plain;charset=utf-8`）  
すべてのリクエストボディに `passcode` を含めます。

| `action` | 主なパラメータ | 動作 |
| :--- | :--- | :--- |
| `verifyAuth` | `passcode`, `folderId?` | パスコードとフォルダ権限を検証し、`{ folderId, folderName, memoCount }` を返却 |
| `list` | `passcode`, `folderId?` | フォルダ直下の全 `.md` ファイルを `{ id, title, content, updatedAt }` 配列で返却 |
| `save` | `passcode`, `folderId?`, `id?`, `title`, `content` | `id` があれば上書き更新、なければ新規 `.md` ファイル作成 |
| `delete` | `passcode`, `folderId?`, `id` | 指定 `id` のファイルを Google Drive のゴミ箱へ移動 |
| `uploadImage` | `passcode`, `folderId?`, `fileName`, `mimeType`, `base64Data` | `images/` サブフォルダ（自動作成）へ画像を保存し `{ id, name, path }` を返却 |
| `getImage` | `passcode`, `folderId?`, `path` | `images/` 内の画像を Base64 文字列で返却（フロントの `IndexedDB` にキャッシュ） |
| `listImages` | `passcode`, `folderId?` | `images/` フォルダ内の画像メタデータ一覧を返却 |
