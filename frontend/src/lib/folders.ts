import type { FolderTreeNode, Memo } from '../types/memo';

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const FOLDER_LINE_RE = /^folder\s*:\s*(.*)$/i;

export const UNFILED_FOLDER_KEY = '__unfiled__';

/**
 * フォルダパスを正規化する（例: " 循環器 ／ 心電図 / " -> "循環器/心電図"）
 */
export function normalizeFolderPath(raw: string): string {
  return raw
    .replace(/[\\／]/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .join('/');
}

/**
 * Markdown先頭の YAML frontmatter から `folder:` パスを抽出する
 */
export function extractFolderFromContent(content: string): string {
  const match = content.match(FRONTMATTER_RE);
  if (!match) return '';

  const lines = match[1].split(/\r?\n/);
  for (const line of lines) {
    const fm = line.match(FOLDER_LINE_RE);
    if (fm) {
      const rawVal = fm[1].trim().replace(/^["']|["']$/g, '');
      return normalizeFolderPath(rawVal);
    }
  }
  return '';
}

/**
 * エディタ・プレビュー表示用に、先頭の `folder:` フロントマター行を取り除いた本文を返す
 */
export function stripFolderFrontmatter(content: string): string {
  const match = content.match(FRONTMATTER_RE);
  if (!match) return content;

  const lines = match[1].split(/\r?\n/);
  const remainingLines = lines.filter((line) => !FOLDER_LINE_RE.test(line.trim()));
  const bodyAfter = content.slice(match[0].length);

  if (remainingLines.every((l) => !l.trim())) {
    // folder以外のプロパティがなければフロントマターブロックごと除去（先頭の空行1つも詰める）
    return bodyAfter.replace(/^\r?\n/, '');
  }

  return `---\n${remainingLines.join('\n')}\n---\n${bodyAfter}`;
}

/**
 * クリーンな本文に対して `folder:` フロントマターを付与・更新する
 * （Google Drive の .md ファイルとしてそのまま同期され、Obsidian とも互換）
 */
export function applyFolderToContent(rawContentOrBody: string, folderPath: string): string {
  const normalizedFolder = normalizeFolderPath(folderPath);
  const match = rawContentOrBody.match(FRONTMATTER_RE);

  if (match) {
    const lines = match[1].split(/\r?\n/);
    const otherLines = lines.filter((line) => !FOLDER_LINE_RE.test(line.trim()));
    const bodyAfter = rawContentOrBody.slice(match[0].length);

    if (!normalizedFolder) {
      if (otherLines.every((l) => !l.trim())) {
        return bodyAfter.replace(/^\r?\n/, '');
      }
      return `---\n${otherLines.join('\n')}\n---\n${bodyAfter}`;
    }

    const updatedLines = [`folder: ${normalizedFolder}`, ...otherLines.filter((l) => l.trim())];
    return `---\n${updatedLines.join('\n')}\n---\n${bodyAfter}`;
  }

  if (!normalizedFolder) {
    return rawContentOrBody;
  }

  const trimmedStart = rawContentOrBody.replace(/^\r?\n/, '');
  return `---\nfolder: ${normalizedFolder}\n---\n\n${trimmedStart}`;
}

/**
 * 指定フォルダ（またはその配下サブフォルダ）にメモが属するか判定する
 */
export function memoMatchesFolder(memoFolder: string, activeFolder: string | null): boolean {
  if (activeFolder === null) return true;
  if (activeFolder === UNFILED_FOLDER_KEY) return memoFolder === '';
  return memoFolder === activeFolder || memoFolder.startsWith(`${activeFolder}/`);
}

/**
 * 全メモとカスタム空フォルダから階層ツリー（FolderTreeNode[]）を構築する
 */
export function buildFolderTree(
  memos: Memo[],
  customFolders: string[] = []
): {
  tree: FolderTreeNode[];
  allFolderPaths: string[];
  unfiledCount: number;
} {
  const directCounts = new Map<string, number>();
  const allPathsSet = new Set<string>();
  let unfiledCount = 0;

  const registerPathWithAncestors = (folderPath: string) => {
    const normalized = normalizeFolderPath(folderPath);
    if (!normalized) return;
    const parts = normalized.split('/');
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      allPathsSet.add(acc);
    }
  };

  for (const cf of customFolders) {
    registerPathWithAncestors(cf);
  }

  for (const memo of memos) {
    const folder = extractFolderFromContent(memo.content);
    if (!folder) {
      unfiledCount++;
      continue;
    }
    registerPathWithAncestors(folder);
    directCounts.set(folder, (directCounts.get(folder) ?? 0) + 1);
  }

  const allFolderPaths = Array.from(allPathsSet).sort((a, b) => a.localeCompare(b, 'ja'));
  const nodeMap = new Map<string, FolderTreeNode>();
  const roots: FolderTreeNode[] = [];

  for (const path of allFolderPaths) {
    const parts = path.split('/');
    const node: FolderTreeNode = {
      name: parts[parts.length - 1],
      path,
      depth: parts.length - 1,
      directCount: directCounts.get(path) ?? 0,
      totalCount: 0,
      children: [],
    };
    nodeMap.set(path, node);

    if (parts.length === 1) {
      roots.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = nodeMap.get(parentPath);
      if (parent) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }
  }

  const computeTotals = (node: FolderTreeNode): number => {
    node.children.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    let sum = node.directCount;
    for (const child of node.children) {
      sum += computeTotals(child);
    }
    node.totalCount = sum;
    return sum;
  };

  roots.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  for (const root of roots) {
    computeTotals(root);
  }

  return {
    tree: roots,
    allFolderPaths,
    unfiledCount,
  };
}
