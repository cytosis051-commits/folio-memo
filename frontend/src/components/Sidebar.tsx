import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cloud,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type { FolderTreeNode, Memo, MemoSearchResult, SyncState } from '../types/memo';
import { normalizeFolderPath, UNFILED_FOLDER_KEY } from '../lib/folders';

interface SidebarProps {
  results: MemoSearchResult[];
  totalCount: number;
  selectedMemoId: string | null;
  searchQuery: string;
  activeTag: string | null;
  activeFolder: string | null;
  folderTree: FolderTreeNode[];
  unfiledCount: number;
  tagCounts: Array<{ tag: string; count: number }>;
  isGasEnabled: boolean;
  folderName: string;
  syncState: SyncState;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (value: string) => void;
  onSelectTag: (tag: string | null) => void;
  onSelectFolder: (folder: string | null) => void;
  onAddCustomFolder: (folderPath: string) => void;
  onSelectMemo: (id: string) => void;
  onCreateMemo: (folderPath?: string) => void;
  onDeleteMemo: (memo: Memo) => void;
  onManualSync: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

const LONG_PRESS_MS = 600;
const MOVE_CANCEL_PX = 10;

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMin < 1) return 'たった今';
  if (diffMin < 60) return `${diffMin}分前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}時間前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}日前`;

  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function highlightText(text: string, query: string): React.ReactNode {
  const terms = query
    .trim()
    .split(/[\s\u3000]+/)
    .filter(Boolean);
  if (terms.length === 0) return text;

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(re);

  return parts.map((part, idx) => {
    const isMatch = terms.some((t) => part.toLowerCase() === t.toLowerCase());
    return isMatch ? (
      <mark key={idx} className="search-mark">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    );
  });
}

export const Sidebar: React.FC<SidebarProps> = ({
  results,
  totalCount,
  selectedMemoId,
  searchQuery,
  activeTag,
  activeFolder,
  folderTree,
  unfiledCount,
  tagCounts,
  isGasEnabled,
  folderName,
  syncState,
  searchInputRef,
  onSearchChange,
  onSelectTag,
  onSelectFolder,
  onAddCustomFolder,
  onSelectMemo,
  onCreateMemo,
  onDeleteMemo,
  onManualSync,
  onOpenSettings,
  onLogout,
}) => {
  const isSyncing = syncState.status === 'syncing';
  const hasError = syncState.status === 'error';

  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());
  const [isFolderSectionOpen, setIsFolderSectionOpen] = useState(true);
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [newFolderInput, setNewFolderInput] = useState('');

  // メモ長押し削除の状態管理
  const [pressingMemoId, setPressingMemoId] = useState<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredIdRef = useRef<string | null>(null);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
    setPressingMemoId(null);
  };

  const handleMemoPointerDown = (e: React.PointerEvent<HTMLButtonElement>, memo: Memo) => {
    // マウス右クリック等は除外
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    cancelLongPress();
    longPressFiredIdRef.current = null;
    pressOriginRef.current = { x: e.clientX, y: e.clientY };
    setPressingMemoId(memo.id);

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      pressOriginRef.current = null;
      longPressFiredIdRef.current = memo.id;
      setPressingMemoId(null);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(25);
      }
      onDeleteMemo(memo);
    }, LONG_PRESS_MS);
  };

  const handleMemoPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pressOriginRef.current) return;
    const dx = e.clientX - pressOriginRef.current.x;
    const dy = e.clientY - pressOriginRef.current.y;
    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
      cancelLongPress();
    }
  };

  const handleMemoClick = (memoId: string) => {
    if (longPressFiredIdRef.current === memoId) {
      longPressFiredIdRef.current = null;
      return;
    }
    onSelectMemo(memoId);
  };

  const toggleFolderExpand = (path: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeFolderPath(newFolderInput);
    if (!normalized) return;
    onAddCustomFolder(normalized);
    onSelectFolder(normalized);
    setNewFolderInput('');
    setIsAddingFolder(false);
    setIsFolderSectionOpen(true);
  };

  const renderFolderNodes = (nodes: FolderTreeNode[]): React.ReactNode => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded = !collapsedFolders.has(node.path);
      const isActive = activeFolder === node.path;

      return (
        <React.Fragment key={node.path}>
          <div
            className={`folder-row ${isActive ? 'folder-row--active' : ''}`}
            style={{ paddingLeft: `${10 + node.depth * 14}px` }}
            data-folder-path={node.path}
          >
            {hasChildren ? (
              <button
                type="button"
                className="folder-chevron-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFolderExpand(node.path);
                }}
                aria-label={isExpanded ? '折りたたむ' : '展開する'}
              >
                {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
            ) : (
              <span className="folder-chevron-spacer" aria-hidden="true" />
            )}

            <button
              type="button"
              className="folder-select-btn"
              onClick={() => onSelectFolder(isActive ? null : node.path)}
            >
              {isActive || (hasChildren && isExpanded) ? (
                <FolderOpen size={14} className="folder-row-icon" />
              ) : (
                <Folder size={14} className="folder-row-icon" />
              )}
              <span className="folder-row-name">{node.name}</span>
              <span className="folder-row-count">{node.totalCount}</span>
            </button>

            <button
              type="button"
              className="folder-quick-add-btn"
              onClick={(e) => {
                e.stopPropagation();
                onCreateMemo(node.path);
              }}
              title={`「${node.path}」に新規メモを作成`}
              aria-label={`${node.path}に新規メモを作成`}
            >
              <Plus size={13} />
            </button>
          </div>

          {hasChildren && isExpanded && renderFolderNodes(node.children)}
        </React.Fragment>
      );
    });
  };

  return (
    <aside className="sidebar" aria-label="メモ一覧と検索">
      <header className="sidebar-header">
        <div className="brand">
          <img
            src="./icons/app-logo.png"
            alt="Folioアイコン"
            className="brand-icon"
            width={28}
            height={28}
          />
          <div className="brand-text">
            <h1 className="brand-title">Folio</h1>
            <span className={`mode-badge ${isGasEnabled ? 'mode-badge--drive' : ''}`}>
              <span
                className={`mode-dot ${
                  hasError ? 'mode-dot--error' : isGasEnabled ? 'mode-dot--drive' : ''
                }`}
              />
              {isGasEnabled ? (
                <>
                  <Cloud size={11} aria-hidden="true" />
                  {folderName || '医学ノート'}
                </>
              ) : (
                <>
                  <HardDrive size={11} aria-hidden="true" />
                  ローカルモード
                </>
              )}
            </span>
          </div>
        </div>

        <div className="sidebar-actions">
          <button
            id="manual-sync-btn"
            type="button"
            className={`icon-btn ${isGasEnabled ? 'icon-btn--accent' : ''}`}
            onClick={onManualSync}
            disabled={isSyncing}
            title={isGasEnabled ? 'Google Driveと手動同期' : 'ローカル同期状態を確認'}
            aria-label="手動同期"
          >
            <RefreshCw size={17} className={isSyncing ? 'spin' : ''} />
          </button>

          {isGasEnabled && (
            <button
              id="sidebar-lock-btn"
              type="button"
              className="icon-btn"
              onClick={onLogout}
              title="ログアウトしてロック"
              aria-label="ログアウトしてロック"
            >
              <Lock size={16} />
            </button>
          )}

          <button
            id="open-settings-btn"
            type="button"
            className="icon-btn"
            onClick={onOpenSettings}
            title="Google Drive連携・ログイン設定"
            aria-label="設定を開く"
          >
            <Settings size={17} />
          </button>
        </div>
      </header>

      {/* トップ固定の高速全文検索バー */}
      <div className="search-box-wrap">
        <div className="search-box">
          <Search size={17} className="search-icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            id="memo-search-input"
            type="search"
            className="search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="タイトル・本文・階層・#タグを検索..."
            aria-label="メモを全文検索"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {searchQuery ? (
            <button
              id="clear-search-btn"
              type="button"
              className="search-clear-btn"
              onClick={() => {
                onSearchChange('');
                searchInputRef.current?.focus();
              }}
              aria-label="検索をクリア"
            >
              <X size={15} />
            </button>
          ) : (
            <span className="search-kbd" aria-hidden="true">
              /
            </span>
          )}
        </div>
      </div>

      {/* タグ自動抽出＆絞り込みチップ */}
      {tagCounts.length > 0 && (
        <div className="tag-bar" role="region" aria-label="タグ絞り込み">
          <button
            type="button"
            className={`tag-chip ${activeTag === null ? 'tag-chip--active' : ''}`}
            onClick={() => onSelectTag(null)}
          >
            すべて
            <span className="tag-chip-count">{totalCount}</span>
          </button>
          {tagCounts.map(({ tag, count }) => {
            const isActive = activeTag === tag;
            return (
              <button
                key={tag}
                type="button"
                className={`tag-chip ${isActive ? 'tag-chip--active' : ''}`}
                onClick={() => onSelectTag(isActive ? null : tag)}
                data-filter-tag={tag}
              >
                #{tag}
                <span className="tag-chip-count">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 階層フォルダツリー */}
      <div className="folder-section" role="region" aria-label="階層フォルダ">
        <div className="folder-section-header">
          <button
            type="button"
            className="folder-section-toggle"
            onClick={() => setIsFolderSectionOpen((v) => !v)}
          >
            {isFolderSectionOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <Layers size={13} />
            <span>階層フォルダ</span>
          </button>
          <button
            id="add-folder-btn"
            type="button"
            className="folder-add-trigger"
            onClick={() => {
              setIsFolderSectionOpen(true);
              setIsAddingFolder((v) => !v);
            }}
            title="新しい階層フォルダを作成（例: 循環器/心電図）"
          >
            <FolderPlus size={13} />
            追加
          </button>
        </div>

        {isAddingFolder && (
          <form className="folder-add-form" onSubmit={handleCreateFolderSubmit}>
            <input
              id="new-folder-input"
              type="text"
              className="folder-add-input"
              value={newFolderInput}
              onChange={(e) => setNewFolderInput(e.target.value)}
              placeholder="例: 循環器/心電図"
              autoFocus
            />
            <button id="confirm-add-folder-btn" type="submit" className="folder-add-submit">
              作成
            </button>
          </form>
        )}

        {isFolderSectionOpen && (
          <div className="folder-tree">
            <div
              className={`folder-row ${activeFolder === null ? 'folder-row--active' : ''}`}
              style={{ paddingLeft: '10px' }}
            >
              <span className="folder-chevron-spacer" aria-hidden="true" />
              <button
                type="button"
                className="folder-select-btn"
                onClick={() => onSelectFolder(null)}
              >
                <Layers size={14} className="folder-row-icon" />
                <span className="folder-row-name">すべてのメモ</span>
                <span className="folder-row-count">{totalCount}</span>
              </button>
            </div>

            {renderFolderNodes(folderTree)}

            {unfiledCount > 0 && folderTree.length > 0 && (
              <div
                className={`folder-row ${
                  activeFolder === UNFILED_FOLDER_KEY ? 'folder-row--active' : ''
                }`}
                style={{ paddingLeft: '10px' }}
              >
                <span className="folder-chevron-spacer" aria-hidden="true" />
                <button
                  type="button"
                  className="folder-select-btn"
                  onClick={() =>
                    onSelectFolder(activeFolder === UNFILED_FOLDER_KEY ? null : UNFILED_FOLDER_KEY)
                  }
                >
                  <Folder size={14} className="folder-row-icon" />
                  <span className="folder-row-name">未分類</span>
                  <span className="folder-row-count">{unfiledCount}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 件数表示＋新規作成 */}
      <div className="list-meta-bar">
        <span className="list-count">
          {searchQuery || activeTag || activeFolder
            ? `${results.length} / ${totalCount} 件`
            : `${totalCount} 件のメモ（長押しで削除）`}
        </span>
        <button
          id="new-memo-btn"
          type="button"
          className="new-memo-btn desktop-new-btn"
          onClick={() => onCreateMemo()}
        >
          <Plus size={15} />
          新規メモ
        </button>
      </div>

      {/* メモ一覧（長押しで削除対応） */}
      <div className="memo-list" role="list">
        {results.length === 0 ? (
          <div className="empty-list-state">
            <p>
              {searchQuery || activeTag || activeFolder
                ? '条件に一致するメモが見つかりませんでした。'
                : 'メモがまだありません。最初のメモを作成しましょう。'}
            </p>
            {(searchQuery || activeTag || activeFolder) && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onSearchChange('');
                  onSelectTag(null);
                  onSelectFolder(null);
                }}
              >
                絞り込みをリセット
              </button>
            )}
          </div>
        ) : (
          results.map(({ memo, folder, tags, snippet }) => {
            const isSelected = memo.id === selectedMemoId;
            const isPressing = pressingMemoId === memo.id;

            return (
              <button
                key={memo.id}
                type="button"
                role="listitem"
                className={`memo-item ${isSelected ? 'memo-item--active' : ''} ${
                  isPressing ? 'memo-item--pressing' : ''
                }`}
                onClick={() => handleMemoClick(memo.id)}
                onPointerDown={(e) => handleMemoPointerDown(e, memo)}
                onPointerMove={handleMemoPointerMove}
                onPointerUp={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onContextMenu={(e) => e.preventDefault()}
                data-memo-id={memo.id}
              >
                <div className="memo-item-top">
                  <span className="memo-item-title">
                    {highlightText(memo.title || '無題のメモ', searchQuery)}
                  </span>
                  <span className="memo-item-date">
                    {isPressing ? (
                      <span className="pressing-delete-hint">削除...</span>
                    ) : (
                      <>
                        {memo.dirty && <span className="dirty-dot" title="未同期の変更あり" />}
                        {formatRelativeDate(memo.updatedAt)}
                      </>
                    )}
                  </span>
                </div>

                {folder && (
                  <span className="memo-item-folder">
                    <Folder size={11} />
                    {folder}
                  </span>
                )}

                <span className="memo-item-snippet">{highlightText(snippet, searchQuery)}</span>

                {tags.length > 0 && (
                  <div className="memo-item-tags">
                    {tags.slice(0, 4).map((tag) => (
                      <span key={tag} className="memo-mini-tag">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                {isPressing && <span className="longpress-progress" aria-hidden="true" />}
              </button>
            );
          })
        )}
      </div>

      {/* iPhone幅向けフローティング新規作成ボタン */}
      <button
        id="mobile-new-memo-fab"
        type="button"
        className="mobile-fab"
        onClick={() => onCreateMemo()}
        aria-label="新規メモを作成"
      >
        <Plus size={20} />
        新規メモ
      </button>
    </aside>
  );
};
