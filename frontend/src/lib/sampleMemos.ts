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
      content: `---
folder: ガイド
---

# Folio へようこそ

**Folio** は、Google Drive を保存先として使える自分専用の軽量 Markdown メモアプリです。

## 主な機能

- **階層わけ（フォルダツリー）**: サイドバーのフォルダツリーで \`循環器/心電図\` のように多階層で整理できます
- **Obsidian 風の内部リンク**: エディタで \`[[\` と入力すると既存メモの候補が自動で表示され、ワンタップでリンク挿入できます
  - 既存のメモへ移動: [[心電図の基本所見]] / [[Google Drive連携メモ]]
  - 未作成のメモを新規作成: [[不整脈の分類]]
- **画像保存＆拡大表示**: エディタ下部の **「画像」ボタン** や貼り付け（\`Cmd+V\`）で図解を挿入し、タップで拡大できます
- **素早い削除**: ゴミ箱ボタンの1タップ、または一覧のメモを **長押し** して削除できます

#ガイド #使い方`,
    },
    {
      id: 'local_sample_ecg',
      isRemote: false,
      title: '心電図の基本所見',
      updatedAt: minsAgo(15),
      dirty: false,
      content: `---
folder: 循環器/心電図
---

# 心電図の基本チェックポイント

1. **心拍数・調律**: 洞調律（P波の後にQRS波）か、RR間隔は整か
2. **電気軸**: Ⅰ・aVF 誘導で正常軸を確認
3. **PQ間隔**: 0.12〜0.20秒（延長なら房室ブロックを疑う）
4. **ST-T変化**: 虚血性変化や電解質異常の有無

## 関連メモ
- [[不整脈の分類]]（クリックで新規作成）
- [[はじめに（Folioの使い方）]]

#循環器 #心電図`,
    },
    {
      id: 'local_sample_drive',
      isRemote: false,
      title: 'Google Drive連携メモ',
      updatedAt: minsAgo(40),
      dirty: false,
      content: `---
folder: ガイド/設定
---

# Google Drive（医学ノート）との連携

設定画面から **GAS Webアプリ URL** と **パスコード** を登録すると、「医学ノート」フォルダ直下の \`.md\` と \`images/\` が自動同期されます。

- 階層フォルダ情報は \`.md\` の先頭に Obsidian 互換の YAML プロパティとして自動保存されるため、そのまま複数端末で同期されます

関連: [[はじめに（Folioの使い方）]]

#設定 #GoogleDrive`,
    },
    {
      id: 'local_sample_reading',
      isRemote: false,
      title: '心不全の治療薬まとめ',
      updatedAt: minsAgo(120),
      dirty: false,
      content: `---
folder: 循環器/薬理
---

# 心不全の標準治療（Fantastic Four）

- **ARNI / ACE阻害薬**
- **β遮断薬**
- **MRA**（ミネラルコルチコイド受容体拮抗薬）
- **SGLT2阻害薬**

関連: [[心電図の基本所見]]

#循環器 #薬理`,
    },
  ];
}
