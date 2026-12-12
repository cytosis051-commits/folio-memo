import type { Memo, MemoSearchResult } from '../types/memo';
import { normalizeImagePath } from './images';

export interface NoteImageAttachment {
  path: string;
  alt: string;
}

const URL_RE = /https?:\/\/[^\s)>"']+/g;
const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(((?:\.\/)?(?:images|attachments)\/[^)\s]+)\)\s*$/i;
const IMAGE_ANY_RE = /!\[([^\]]*)\]\(((?:\.\/)?(?:images|attachments)\/[^)\s]+)\)/gi;
const TAG_RE =
  /(^|[\s、。.,()（）「」【】])#([A-Za-z0-9_\-\/\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3400-\u4DBF]+)/gu;

/**
 * 保存済みのメモ本文から「プレーンテキスト本文」と「添付画像一覧」を分離する
 * （Google Drive上の .md 形式とそのまま互換を保つため、画像参照は末尾の ![](images/...) として保持）
 */
export function parseNoteContent(rawContent: string): {
  text: string;
  images: NoteImageAttachment[];
} {
  const images: NoteImageAttachment[] = [];
  const seenPaths = new Set<string>();
  const keptLines: string[] = [];

  for (const line of rawContent.split(/\r?\n/)) {
    const lineMatch = line.trim().match(IMAGE_LINE_RE);
    if (lineMatch) {
      const path = normalizeImagePath(lineMatch[2]);
      if (!seenPaths.has(path)) {
        seenPaths.add(path);
        images.push({
          path,
          alt: lineMatch[1].trim() || '写真',
        });
      }
      continue;
    }

    // 行中に埋め込まれた相対画像記法も安全に拾って添付欄へ移動
    let cleanedLine = line;
    IMAGE_ANY_RE.lastIndex = 0;
    let inlineMatch: RegExpExecArray | null;
    while ((inlineMatch = IMAGE_ANY_RE.exec(line)) !== null) {
      const path = normalizeImagePath(inlineMatch[2]);
      if (!seenPaths.has(path)) {
        seenPaths.add(path);
        images.push({
          path,
          alt: inlineMatch[1].trim() || '写真',
        });
      }
    }
    cleanedLine = cleanedLine.replace(IMAGE_ANY_RE, '').trimEnd();
    keptLines.push(cleanedLine);
  }

  // 画像行を取り除いた後の末尾の余分な空行だけ整える
  while (keptLines.length > 0 && keptLines[keptLines.length - 1] === '' && images.length > 0) {
    keptLines.pop();
  }

  return {
    text: keptLines.join('\n'),
    images,
  };
}

/**
 * プレーンテキスト本文と添付画像一覧を、Google Drive保存用の単一テキストに結合する
 */
export function serializeNoteContent(text: string, images: NoteImageAttachment[]): string {
  if (images.length === 0) {
    return text;
  }

  const imageLines = images.map((img) => {
    const safeAlt = (img.alt || '写真').replace(/[\[\]\r\n]/g, '');
    return `![${safeAlt}](${normalizeImagePath(img.path)})`;
  });

  const cleanText = text.replace(/\s+$/, '');
  if (!cleanText) {
    return imageLines.join('\n');
  }
  return `${cleanText}\n\n${imageLines.join('\n')}`;
}

/**
 * 本文中から #タグ を自動抽出する（重複除去・出現順維持）
 */
export function extractTags(rawContent: string): string[] {
  const { text } = parseNoteContent(rawContent);
  const sanitized = text.replace(URL_RE, ' ');
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  TAG_RE.lastIndex = 0;

  while ((match = TAG_RE.exec(sanitized)) !== null) {
    const tag = match[2]?.trim();
    if (tag) {
      found.add(tag);
    }
  }
  return Array.from(found);
}

function buildSnippet(rawContent: string, terms: string[]): string {
  const { text, images } = parseNoteContent(rawContent);
  const plain = text.replace(/\s+/g, ' ').trim();

  if (!plain) {
    return images.length > 0 ? `写真 ${images.length}枚` : '本文はまだありません';
  }

  if (terms.length > 0) {
    const lower = plain.toLowerCase();
    for (const term of terms) {
      const idx = lower.indexOf(term);
      if (idx !== -1) {
        const start = Math.max(0, idx - 22);
        const end = Math.min(plain.length, idx + term.length + 68);
        const prefix = start > 0 ? '…' : '';
        const suffix = end < plain.length ? '…' : '';
        return `${prefix}${plain.slice(start, end)}${suffix}`;
      }
    }
  }

  const base = plain.length > 96 ? `${plain.slice(0, 96)}…` : plain;
  return images.length > 0 ? `${base}（写真${images.length}枚）` : base;
}

/**
 * タイトル・本文・タグに対する高速ローカル全文検索（スペース区切りAND検索）
 */
export function searchMemos(
  memos: Memo[],
  query: string,
  activeTag: string | null
): MemoSearchResult[] {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/[\s\u3000]+/)
    .filter(Boolean);

  const results: MemoSearchResult[] = [];

  for (const memo of memos) {
    const tags = extractTags(memo.content);
    if (activeTag && !tags.includes(activeTag)) {
      continue;
    }

    const { text } = parseNoteContent(memo.content);
    const titleLower = memo.title.toLowerCase();
    const contentLower = text.toLowerCase();
    const tagsLower = tags.map((t) => `#${t.toLowerCase()}`).join(' ');

    if (terms.length > 0) {
      let matchedAll = true;
      let score = 0;

      for (const term of terms) {
        const inTitle = titleLower.includes(term);
        const inTags = tagsLower.includes(term);
        const inContent = contentLower.includes(term);

        if (!inTitle && !inTags && !inContent) {
          matchedAll = false;
          break;
        }

        if (titleLower === term) score += 100;
        else if (titleLower.startsWith(term)) score += 60;
        else if (inTitle) score += 40;
        if (inTags) score += 25;
        if (inContent) score += 10;
      }

      if (!matchedAll) continue;

      results.push({
        memo,
        tags,
        snippet: buildSnippet(memo.content, terms),
        score,
      });
    } else {
      results.push({
        memo,
        tags,
        snippet: buildSnippet(memo.content, []),
        score: 0,
      });
    }
  }

  if (terms.length > 0) {
    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.memo.updatedAt).getTime() - new Date(a.memo.updatedAt).getTime();
    });
  } else {
    results.sort(
      (a, b) => new Date(b.memo.updatedAt).getTime() - new Date(a.memo.updatedAt).getTime()
    );
  }

  return results;
}

export function collectTagCounts(memos: Memo[]): Array<{ tag: string; count: number }> {
  const map = new Map<string, number>();
  for (const memo of memos) {
    const tags = extractTags(memo.content);
    for (const tag of tags) {
      map.set(tag, (map.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(map.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ja'));
}
