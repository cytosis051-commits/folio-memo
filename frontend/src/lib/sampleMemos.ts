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
      content: `Folio は、Google Drive にそのまま保存できるシンプルなメモアプリです。

・上部の検索バーからタイトル・本文・#タグ を即座に検索できます
・「写真を追加」ボタンや画像の貼り付けで、図解や写真をメモに添付できます（タップで拡大表示）
・右上のゴミ箱ボタン、または一覧のメモを長押しするとすぐに削除できます

#ガイド #使い方`,
    },
    {
      id: 'local_sample_ecg',
      isRemote: false,
      title: '心電図の基本所見',
      updatedAt: minsAgo(15),
      dirty: false,
      content: `1. 心拍数・調律：洞調律（P波の後にQRS波）か、RR間隔は整か
2. 電気軸：Ⅰ・aVF 誘導で正常軸を確認
3. PQ間隔：0.12〜0.20秒（延長なら房室ブロックを疑う）
4. ST-T変化：虚血性変化や電解質異常の有無

#循環器 #心電図`,
    },
    {
      id: 'local_sample_drive',
      isRemote: false,
      title: 'Google Drive連携メモ',
      updatedAt: minsAgo(40),
      dirty: false,
      content: `設定画面から GAS Webアプリ URL とパスコードを登録すると、「医学ノート」フォルダと自動で同期されます。

添付した写真も images フォルダへ自動で保存されます。

#設定 #GoogleDrive`,
    },
  ];
}
