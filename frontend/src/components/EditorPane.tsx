import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, Folder, ImagePlus, Link2, Loader2 } from 'lucide-react';
import { normalizeFolderPath } from '../lib/folders';

export interface WikiLinkCandidate {
  id: string;
  title: string;
  folder: string;
}

interface EditorPaneProps {
  memoId: string;
  title: string;
  body: string;
  folder: string;
  allFolderPaths: string[];
  linkCandidates: WikiLinkCandidate[];
  withDivider: boolean;
  isUploadingImage: boolean;
  onTitleChange: (nextTitle: string) => void;
  onBodyChange: (nextBody: string) => void;
  onFolderChange: (nextFolder: string) => void;
  onUploadImages: (files: File[]) => Promise<string[]>;
}

const QUICK_INSERTS: Array<{ label: string; before: string; after?: string; placeholder?: string }> = [
  { label: '#タグ', before: '#', placeholder: 'タグ' },
  { label: '見出し', before: '## ', placeholder: '見出し' },
  { label: 'チェック', before: '- [ ] ', placeholder: 'タスク' },
  { label: '太字', before: '**', after: '**', placeholder: 'テキスト' },
  { label: '引用', before: '> ', placeholder: '' },
  { label: 'コード', before: '`', after: '`', placeholder: 'code' },
];

interface WikiAutocompleteState {
  startIndex: number;
  query: string;
}

export const EditorPane: React.FC<EditorPaneProps> = ({
  memoId,
  title,
  body,
  folder,
  allFolderPaths,
  linkCandidates,
  withDivider,
  isUploadingImage,
  onTitleChange,
  onBodyChange,
  onFolderChange,
  onUploadImages,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  // フォルダ選択ドロップダウン
  const [isFolderMenuOpen, setIsFolderMenuOpen] = useState(false);
  const [customFolderInput, setCustomFolderInput] = useState('');

  // Obsidian風 `[[` オートコンプリート
  const [wikiMenu, setWikiMenu] = useState<WikiAutocompleteState | null>(null);
  const [selectedWikiIdx, setSelectedWikiIdx] = useState(0);

  const filteredCandidates = useMemo(() => {
    if (!wikiMenu) return [];
    const q = wikiMenu.query.trim().toLowerCase();
    const list = linkCandidates.filter((c) => {
      if (c.id === memoId || !c.title.trim()) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.folder.toLowerCase().includes(q)
      );
    });
    return list.slice(0, 8);
  }, [linkCandidates, memoId, wikiMenu]);

  const detectWikiTrigger = (text: string, cursorPos: number) => {
    const beforeCursor = text.slice(0, cursorPos);
    // `![[` (画像埋め込み) は除外し、`[[` の入力中だけ検出
    const match = beforeCursor.match(/(^|[^!])\[\[([^\[\]\r\n]*)$/);
    if (!match) {
      setWikiMenu(null);
      return;
    }
    const bracketOffset = match[1] ? match.index! + match[1].length : match.index!;
    setWikiMenu({
      startIndex: bracketOffset,
      query: match[2],
    });
    setSelectedWikiIdx(0);
  };

  const applyWikiCompletion = (targetTitle: string) => {
    const el = textareaRef.current;
    if (!wikiMenu) return;

    const cursorPos = el?.selectionStart ?? body.length;
    const before = body.slice(0, wikiMenu.startIndex);
    const after = body.slice(cursorPos);
    const hasClosing = after.startsWith(']]');
    const insertion = hasClosing ? `[[${targetTitle}` : `[[${targetTitle}]]`;
    const nextBody = `${before}${insertion}${after}`;

    onBodyChange(nextBody);
    setWikiMenu(null);

    const nextCursor = before.length + insertion.length + (hasClosing ? 2 : 0);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    onBodyChange(next);
    detectWikiTrigger(next, e.target.selectionStart ?? next.length);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!wikiMenu) return;

    const totalItems =
      filteredCandidates.length + (wikiMenu.query.trim() ? 1 : 0);

    if (e.key === 'Escape') {
      e.preventDefault();
      setWikiMenu(null);
      return;
    }

    if (totalItems === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedWikiIdx((prev) => (prev + 1) % totalItems);
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedWikiIdx((prev) => (prev - 1 + totalItems) % totalItems);
      return;
    }

    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      if (selectedWikiIdx < filteredCandidates.length) {
        applyWikiCompletion(filteredCandidates[selectedWikiIdx].title);
      } else if (wikiMenu.query.trim()) {
        applyWikiCompletion(wikiMenu.query.trim());
      }
    }
  };

  const handleInsertWikiBracket = () => {
    const el = textareaRef.current;
    if (!el) {
      const next = `${body}[[`;
      onBodyChange(next);
      detectWikiTrigger(next, next.length);
      return;
    }

    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const selected = body.slice(start, end);

    if (selected) {
      const next = `${body.slice(0, start)}[[${selected}]]${body.slice(end)}`;
      onBodyChange(next);
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + selected.length + 4;
        el.setSelectionRange(pos, pos);
      });
      return;
    }

    const next = `${body.slice(0, start)}[[${body.slice(end)}`;
    const nextPos = start + 2;
    onBodyChange(next);
    detectWikiTrigger(next, nextPos);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  const insertTextAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      const sep = body && !body.endsWith('\n') ? '\n' : '';
      onBodyChange(`${body}${sep}${snippet}\n`);
      return;
    }

    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const before = body.slice(0, start);
    const after = body.slice(end);
    const leadingNewline = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const trailingNewline = after.length > 0 && !after.startsWith('\n') ? '\n' : '';

    const next = `${before}${leadingNewline}${snippet}${trailingNewline}${after}`;
    onBodyChange(next);

    const nextCursor = (before + leadingNewline + snippet + trailingNewline).length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleQuickInsert = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      onBodyChange(`${body}${before}${placeholder}${after}`);
      return;
    }

    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const selected = body.slice(start, end);
    const inner = selected || placeholder;
    const next = `${body.slice(0, start)}${before}${inner}${after}${body.slice(end)}`;

    onBodyChange(next);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + inner.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const processImageFiles = async (rawFiles: File[]) => {
    const imageFiles = rawFiles.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const markdownSnippets = await onUploadImages(imageFiles);
    if (markdownSnippets.length > 0) {
      insertTextAtCursor(markdownSnippets.join('\n'));
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length > 0) {
      await processImageFiles(files);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const pastedImages: File[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) pastedImages.push(file);
      }
    }
    if (pastedImages.length === 0) return;

    e.preventDefault();
    await processImageFiles(pastedImages);
  };

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      if (!isDraggingImage) setIsDraggingImage(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDraggingImage(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingImage(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      await processImageFiles(files);
    }
  };

  const handleAssignCustomFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeFolderPath(customFolderInput);
    onFolderChange(normalized);
    setCustomFolderInput('');
    setIsFolderMenuOpen(false);
  };

  const showCreateCustomWikiOption =
    wikiMenu &&
    wikiMenu.query.trim().length > 0 &&
    !filteredCandidates.some(
      (c) => c.title.toLowerCase() === wikiMenu.query.trim().toLowerCase()
    );

  return (
    <section
      className={`editor-pane ${withDivider ? 'editor-pane--with-divider' : ''} ${
        isDraggingImage ? 'editor-pane--dragging' : ''
      }`}
      aria-label="Markdownエディタ"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="editor-pane-label">
        <span>Markdown 編集</span>
        <span className="editor-pane-meta">
          {isUploadingImage && (
            <span className="upload-status-inline">
              <Loader2 size={12} className="spin" />
              画像を保存中...
            </span>
          )}
          <span>{body.length.toLocaleString()} 文字</span>
        </span>
      </div>

      {/* モバイル幅でのタイトル編集欄 */}
      <div className="mobile-title-bar">
        <input
          id="mobile-memo-title-input"
          type="text"
          className="mobile-title-input"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="メモのタイトル..."
          aria-label="メモタイトル"
        />
      </div>

      {/* 階層フォルダ設定バー */}
      <div className="folder-picker-bar">
        <div className="folder-picker-wrap">
          <button
            id="memo-folder-btn"
            type="button"
            className={`folder-picker-btn ${folder ? 'folder-picker-btn--assigned' : ''}`}
            onClick={() => setIsFolderMenuOpen((v) => !v)}
            aria-expanded={isFolderMenuOpen}
          >
            <Folder size={13} />
            <span>{folder || '未分類（階層を設定）'}</span>
            <ChevronDown size={13} />
          </button>

          {isFolderMenuOpen && (
            <div id="folder-picker-dropdown" className="folder-dropdown">
              <form className="folder-dropdown-form" onSubmit={handleAssignCustomFolder}>
                <input
                  id="memo-folder-custom-input"
                  type="text"
                  className="folder-dropdown-input"
                  value={customFolderInput}
                  onChange={(e) => setCustomFolderInput(e.target.value)}
                  placeholder="階層を入力（例: 循環器/心電図）"
                  autoFocus
                />
                <button type="submit" className="folder-add-submit">
                  設定
                </button>
              </form>

              <div className="folder-dropdown-list">
                <button
                  type="button"
                  className={`folder-dropdown-item ${!folder ? 'folder-dropdown-item--active' : ''}`}
                  onClick={() => {
                    onFolderChange('');
                    setIsFolderMenuOpen(false);
                  }}
                >
                  <span>未分類</span>
                </button>
                {allFolderPaths.map((fp) => (
                  <button
                    key={fp}
                    type="button"
                    className={`folder-dropdown-item ${
                      folder === fp ? 'folder-dropdown-item--active' : ''
                    }`}
                    onClick={() => {
                      onFolderChange(fp);
                      setIsFolderMenuOpen(false);
                    }}
                  >
                    <Folder size={13} />
                    <span>{fp}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <textarea
        ref={textareaRef}
        id="memo-editor-textarea"
        className="editor-textarea"
        value={body}
        onChange={handleTextareaChange}
        onKeyDown={handleTextareaKeyDown}
        onClick={(e) => {
          const el = e.currentTarget;
          detectWikiTrigger(el.value, el.selectionStart ?? el.value.length);
        }}
        onPaste={handlePaste}
        placeholder={
          'Markdownで自由に記入...\n\n例:\n- [[ と入力すると既存メモのリンク候補を表示\n- #循環器 #心電図 でタグ付け\n- 下の「画像」ボタンや貼り付け（Cmd+V）で図解を挿入'
        }
        aria-label="メモ本文"
        spellCheck={false}
      />

      {/* Obsidian風 [[ 内部リンク補完メニュー */}
      {wikiMenu && (filteredCandidates.length > 0 || showCreateCustomWikiOption) && (
        <div
          id="wiki-autocomplete-menu"
          className="wiki-autocomplete"
          role="listbox"
          aria-label="内部リンク候補"
        >
          <div className="wiki-autocomplete-header">
            <Link2 size={13} />
            <span>リンク先のメモを選択（↑↓ / Enter）</span>
          </div>
          {filteredCandidates.map((cand, idx) => (
            <button
              key={cand.id}
              type="button"
              role="option"
              aria-selected={idx === selectedWikiIdx}
              className={`wiki-autocomplete-item ${
                idx === selectedWikiIdx ? 'wiki-autocomplete-item--active' : ''
              }`}
              onMouseDown={(e) => {
                e.preventDefault();
                applyWikiCompletion(cand.title);
              }}
            >
              <span className="wiki-autocomplete-title">{cand.title}</span>
              {cand.folder && (
                <span className="wiki-autocomplete-folder">{cand.folder}</span>
              )}
            </button>
          ))}
          {showCreateCustomWikiOption && (
            <button
              type="button"
              role="option"
              aria-selected={selectedWikiIdx === filteredCandidates.length}
              className={`wiki-autocomplete-item wiki-autocomplete-item--new ${
                selectedWikiIdx === filteredCandidates.length
                  ? 'wiki-autocomplete-item--active'
                  : ''
              }`}
              onMouseDown={(e) => {
                e.preventDefault();
                applyWikiCompletion(wikiMenu.query.trim());
              }}
            >
              <span className="wiki-autocomplete-title">
                「{wikiMenu.query.trim()}」を新規リンクとして挿入
              </span>
            </button>
          )}
        </div>
      )}

      {isDraggingImage && (
        <div className="editor-drop-overlay" aria-hidden="true">
          <ImagePlus size={28} />
          <span>ここにドロップして画像を挿入</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        id="memo-image-file-input"
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <div className="editor-quickbar" role="toolbar" aria-label="Markdownクイック挿入">
        <button
          id="insert-image-btn"
          type="button"
          className="quick-insert-btn quick-insert-btn--accent"
          disabled={isUploadingImage}
          onClick={() => fileInputRef.current?.click()}
          title="写真・画像を選択して挿入（ドラッグ＆ドロップ・貼り付けにも対応）"
        >
          {isUploadingImage ? <Loader2 size={13} className="spin" /> : <ImagePlus size={13} />}
          画像
        </button>

        <button
          id="insert-wiki-link-btn"
          type="button"
          className="quick-insert-btn quick-insert-btn--accent"
          onClick={handleInsertWikiBracket}
          title="[[ を挿入してメモ候補からリンク"
        >
          <Link2 size={13} />
          [[リンク]]
        </button>

        {QUICK_INSERTS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="quick-insert-btn"
            onClick={() => handleQuickInsert(item.before, item.after, item.placeholder)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );
};
