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

## 主な機能

- **サクサク全文検索**: 上部の検索バーからタイトル・本文・\`#タグ\` を通信待ちなしで絞り込めます
- **画像保存＆拡大表示**: エディタ下部の **「画像」ボタン** や貼り付け（\`Cmd+V\`）で図解や写真を挿入し、プレビューをタップして拡大できます
- **素早い削除**: 右上のゴミ箱ボタンの1タップ、または一覧のメモを **長押し** して削除できます

#ガイド #使い方`,
    },
    {
      id: 'local_sample_ecg',
      isRemote: false,
      title: '心電図の基本所見',
      updatedAt: minsAgo(15),
      dirty: false,
      content: `# 心電図の基本チェックポイント

1. **心拍数・調律**: 洞調律（P波の後にQRS波）か、RR間隔は整か
2. **電気軸**: Ⅰ・aVF 誘導で正常軸を確認
3. **PQ間隔**: 0.12〜0.20秒（延長なら房室ブロックを疑う）
4. **ST-T変化**: 虚血性変化や電解質異常の有無

#循環器 #心電図`,
    },
    {
      id: 'local_sample_drive',
      isRemote: false,
      title: 'Google Drive連携メモ',
      updatedAt: minsAgo(40),
      dirty: false,
      content: `# Google Drive（医学ノート）との連携

設定画面から **GAS Webアプリ URL** と **パスコード** を登録すると、「医学ノート」フォルダ直下の \`.md\` と \`images/\` が自動同期されます。

#設定 #GoogleDrive`,
    },
  ];
}
