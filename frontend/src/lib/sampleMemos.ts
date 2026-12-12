import type { Memo } from '../types/memo';

export function createSampleMemos(): Memo[] {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();

  return [
    {
      id: 'local_sample_welcome',
      isRemote: false,
      title: 'はじめに（Folioの使い方）',
      updatedAt: minsAgo(2),
      dirty: false,
      content: `# Folio へようこそ

**Folio** は、Google Drive を保存先として使える自分専用の軽量 Markdown メモアプリです。
現在は **ローカル（モック）モード** で動作しており、全メモがブラウザ内の \`IndexedDB\` に即座にキャッシュされます。

## 主な機能

- **サクサク全文検索**: 上部の検索バーからタイトル・本文・タグを通信待ちゼロで絞り込めます
- **内部リンク**: \`[[メモタイトル]]\` でメモ同士をつなげられます
  - 既存のメモへ移動: [[Google Drive連携メモ]] / [[iPhoneでの検索とPWA設定]]
  - 未作成のメモを新規作成: [[次のプロジェクト構想]]
- **タグ自動抽出**: 本文中に \`#タグ\` を書くだけで一覧からワンタップ絞り込みできます

> 💡 PC幅では「左エディタ／右プレビュー」の左右分割表示、iPhone幅では「閲覧／編集」の切替表示に自動で最適化されます。

### 次に試してみること
- [x] 上の検索バーに「検索」や「読書」と入力してみる
- [ ] [[読書メモ：アイデアのつくり方]] を開いてみる
- [ ] 右上の設定アイコンから Google Drive フォルダを連携する

#ガイド #使い方`,
    },
    {
      id: 'local_sample_drive',
      isRemote: false,
      title: 'Google Drive連携メモ',
      updatedAt: minsAgo(18),
      dirty: false,
      content: `# Google Drive との連携手順

設定画面から以下の 2 つを登録すると、指定フォルダ直下の \`.md\` ファイルと自動同期されます。

1. **GAS Webアプリ URL**（\`https://script.google.com/macros/s/.../exec\`）
2. **Google Drive フォルダ ID**（フォルダURLをそのまま貼り付けても自動でIDを抽出します）

## 同期のしくみ

- 編集中はまず \`IndexedDB\` へ即時保存されるため、オフラインでも消えません
- GAS設定済みの場合、入力が落ち着くと自動で Google Drive へ保存されます
- ヘッダーの **同期ボタン** からいつでも手動同期できます

## 関連メモ
- [[はじめに（Folioの使い方）]]
- [[次のプロジェクト構想]]（未作成リンクのテスト用）

#設定 #GoogleDrive`,
    },
    {
      id: 'local_sample_iphone',
      isRemote: false,
      title: 'iPhoneでの検索とPWA設定',
      updatedAt: minsAgo(65),
      dirty: false,
      content: `# iPhone Safari でアプリのように使う

Safari の共有ボタンから **「ホーム画面に追加」** を選ぶと、アドレスバーなしのフルスクリーンアプリ（PWA）として起動できます。

## モバイルで快適に使うコツ

- 起動直後にトップの検索バーへすぐアクセスできます
- タグチップを横スクロールして1タップで絞り込めます
- メモを開いた状態では上部の **「閲覧 / 編集」** トグルで片手操作しやすくなっています
- 編集画面下部のクイック挿入バーから \`[[ ]]\` や \`#\` を素早く入力できます

関連: [[はじめに（Folioの使い方）]]

#iPhone #ガイド #検索`,
    },
    {
      id: 'local_sample_reading',
      isRemote: false,
      title: '読書メモ：アイデアのつくり方',
      updatedAt: minsAgo(180),
      dirty: false,
      content: `# アイデアのつくり方（ジェームス・W・ヤング）

> アイデアとは既存の要素の新しい組み合わせ以外の何ものでもない。

## 5つのステップ

1. **資料を集める**（特殊資料と一般資料の両方）
2. **資料に手を加える**（組み合わせを試行錯誤し、メモに書き出す）
3. **孵化させる**（一度意識から手放して散歩や睡眠をとる）
4. **アイデアの誕生**（ふとした瞬間に閃く）
5. **具体化と検証**（現実の課題に合わせて磨く）

## 自分のメモ運用への応用
日々の気づきを小さな \`.md\` ファイルとして残し、\`[[リンク]]\` でつないでおくと第2ステップが圧倒的に楽になる。

関連: [[はじめに（Folioの使い方）]] / [[日々のふりかえり]]

#読書 #アイデア`,
    },
  ];
}
