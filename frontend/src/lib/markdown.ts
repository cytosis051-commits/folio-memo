import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Memo, MemoSearchResult } from '../types/memo';
import { normalizeImagePath } from './images';

marked.setOptions({
  gfm: true,
  breaks: true,
});

const CODE_BLOCK_RE = /```[\s\S]*?```|`[^`\n]*`/g;
const URL_RE = /https?:\/\/[^\s)>"']+/g;
const IMAGE_EMBED_WIKI_RE = /!\[\[([^\[\]\r\n]+?)\]\]/g;
const IMAGE_MD_RELATIVE_RE = /!\[([^\]]*)\]\(((?:\.\/)?(?:images|attachments)\/[^)\s]+)\)/gi;
const WIKI_LINK_RE = /\[\[([^\[\]\r\n]+?)\]\]/g;
// 見出し(# タイトル)やURLフラグメントを除き、先頭または空白・句読点直後の #タグ を抽出
const TAG_RE =
  /(^|[\s、。.,()（）「」【】])#([A-Za-z0-9_\-\/\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3400-\u4DBF]+)/gu;

function stripCodeBlocks(text: string): string {
  return text.replace(CODE_BLOCK_RE, ' ');
}

/**
 * 本文中から #タグ を自動抽出する（重複除去・出現順維持）
 */
export function extractTags(content: string): string[] {
  const sanitized = stripCodeBlocks(content)
    .replace(IMAGE_MD_RELATIVE_RE, ' ')
    .replace(IMAGE_EMBED_WIKI_RE, ' ')
    .replace(URL_RE, ' ');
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

/**
 * 本文中から [[メモタイトル]] または [[メモタイトル|表示名]] の参照先タイトル一覧を抽出する
 * （![[画像]] は除外）
 */
export function extractWikiLinks(content: string): string[] {
  const sanitized = stripCodeBlocks(content).replace(IMAGE_EMBED_WIKI_RE, ' ');
  const links = new Set<string>();
  let match: RegExpExecArray | null;
  WIKI_LINK_RE.lastIndex = 0;

  while ((match = WIKI_LINK_RE.exec(sanitized)) !== null) {
    const raw = match[1].trim();
    if (!raw) continue;
    const [target] = raw.split('|');
    const cleanTarget = target.trim();
    if (cleanTarget) {
      links.add(cleanTarget);
    }
  }
  return Array.from(links);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDriveImageFigure(rawPath: string, caption: string): string {
  const normalized = normalizeImagePath(rawPath);
  const safePath = escapeHtml(normalized);
  const safeAlt = escapeHtml(caption || normalized.replace(/^images\//, ''));
  const showCaption = caption && caption !== '画像' && caption !== normalized;

  return `<figure class="memo-image-figure"><img class="memo-image memo-image--loading" data-image-path="${safePath}" alt="${safeAlt}" loading="lazy" />${
    showCaption ? `<figcaption class="memo-image-caption">${safeAlt}</figcaption>` : ''
  }</figure>`;
}

/**
 * MarkdownをHTMLへ変換し、画像（Driveキャッシュ対応）・[[内部リンク]]・#タグ を変換してサニタイズする
 */
export function renderMarkdown(content: string, existingTitlesLower: Set<string>): string {
  const placeholders: string[] = [];
  const hold = (snippet: string) => {
    const token = `@@FOLIO_HOLD_${placeholders.length}@@`;
    placeholders.push(snippet);
    return token;
  };

  let prepared = content.replace(CODE_BLOCK_RE, (m) => hold(m));

  // 1. Obsidian形式の画像埋め込み: ![[img_xxx.webp]] / ![[images/foo.png|説明]]
  prepared = prepared.replace(IMAGE_EMBED_WIKI_RE, (_full, inner: string) => {
    const [rawTarget, rawCaption] = inner.split('|');
    const target = rawTarget.trim();
    if (!target) return _full;
    const caption = (rawCaption ?? '').trim();
    return hold(buildDriveImageFigure(target, caption));
  });

  // 2. 標準Markdown形式のローカル/Drive相対画像: ![説明](images/img_xxx.webp)
  prepared = prepared.replace(IMAGE_MD_RELATIVE_RE, (_full, alt: string, path: string) => {
    return hold(buildDriveImageFigure(path, alt.trim()));
  });

  // 3. [[タイトル]] または [[タイトル|表示名]] を内部リンクHTMLへ変換
  prepared = prepared.replace(WIKI_LINK_RE, (_full, inner: string) => {
    const [rawTarget, rawAlias] = inner.split('|');
    const target = rawTarget.trim();
    const label = (rawAlias ?? rawTarget).trim();
    if (!target) return _full;

    const exists = existingTitlesLower.has(target.toLowerCase());
    const className = exists ? 'wiki-link' : 'wiki-link wiki-link--missing';
    const titleAttr = exists
      ? `「${escapeHtml(target)}」を開く`
      : `「${escapeHtml(target)}」を新規作成`;

    return hold(
      `<a href="#wiki" class="${className}" data-wiki-target="${escapeHtml(target)}" title="${titleAttr}">${escapeHtml(label)}</a>`
    );
  });

  // 4. URLを退避してからインライン #タグ をリンク化
  const urlHolders: string[] = [];
  prepared = prepared.replace(URL_RE, (u) => {
    const token = `@@FOLIO_URL_${urlHolders.length}@@`;
    urlHolders.push(u);
    return token;
  });

  prepared = prepared.replace(TAG_RE, (full, prefix: string, tag: string) => {
    if (!tag) return full;
    return `${prefix}${hold(
      `<a href="#tag" class="inline-tag" data-tag="${escapeHtml(tag)}" title="#${escapeHtml(tag)} で絞り込み">#${escapeHtml(tag)}</a>`
    )}`;
  });

  prepared = prepared.replace(/@@FOLIO_URL_(\d+)@@/g, (_m, idx) => urlHolders[Number(idx)] ?? '');
  prepared = prepared.replace(/@@FOLIO_HOLD_(\d+)@@/g, (_m, idx) => placeholders[Number(idx)] ?? '');

  const rawHtml = marked.parse(prepared, { async: false }) as string;

  return DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['data-wiki-target', 'data-tag', 'data-image-path', 'target', 'rel', 'loading'],
  });
}

function buildSnippet(content: string, terms: string[]): string {
  const plain = content
    .replace(/```[\s\S]*?```/g, ' [コード] ')
    .replace(IMAGE_EMBED_WIKI_RE, ' [画像] ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, ' [画像] ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/[*_~`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!plain) return '本文はまだありません';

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

  return plain.length > 96 ? `${plain.slice(0, 96)}…` : plain;
}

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

    const titleLower = memo.title.toLowerCase();
    const contentLower = memo.content.toLowerCase();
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

export function findBacklinks(memos: Memo[], targetMemo: Memo): Memo[] {
  const targetLower = targetMemo.title.trim().toLowerCase();
  if (!targetLower) return [];

  return memos.filter((other) => {
    if (other.id === targetMemo.id) return false;
    const links = extractWikiLinks(other.content);
    return links.some((l) => l.toLowerCase() === targetLower);
  });
}
