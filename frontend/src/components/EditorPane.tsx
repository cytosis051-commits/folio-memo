import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2 } from 'lucide-react';

interface EditorPaneProps {
  title: string;
  content: string;
  withDivider: boolean;
  isUploadingImage: boolean;
  onTitleChange: (nextTitle: string) => void;
  onContentChange: (nextContent: string) => void;
  onUploadImages: (files: File[]) => Promise<string[]>;
}

const QUICK_INSERTS: Array<{ label: string; before: string; after?: string; placeholder?: string }> = [
  { label: '[[リンク]]', before: '[[', after: ']]', placeholder: 'メモタイトル' },
  { label: '#タグ', before: '#', placeholder: 'タグ' },
  { label: '見出し', before: '## ', placeholder: '見出し' },
  { label: 'チェック', before: '- [ ] ', placeholder: 'タスク' },
  { label: '太字', before: '**', after: '**', placeholder: 'テキスト' },
  { label: '引用', before: '> ', placeholder: '' },
  { label: 'コード', before: '`', after: '`', placeholder: 'code' },
];

export const EditorPane: React.FC<EditorPaneProps> = ({
  title,
  content,
  withDivider,
  isUploadingImage,
  onTitleChange,
  onContentChange,
  onUploadImages,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const insertTextAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      const sep = content && !content.endsWith('\n') ? '\n' : '';
      onContentChange(`${content}${sep}${snippet}\n`);
      return;
    }

    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const before = content.slice(0, start);
    const after = content.slice(end);
    const leadingNewline = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    const trailingNewline = after.length > 0 && !after.startsWith('\n') ? '\n' : '';

    const next = `${before}${leadingNewline}${snippet}${trailingNewline}${after}`;
    onContentChange(next);

    const nextCursor = (before + leadingNewline + snippet + trailingNewline).length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleQuickInsert = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      onContentChange(`${content}${before}${placeholder}${after}`);
      return;
    }

    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end);
    const inner = selected || placeholder;
    const next = `${content.slice(0, start)}${before}${inner}${after}${content.slice(end)}`;

    onContentChange(next);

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
          <span>{content.length.toLocaleString()} 文字</span>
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

      <textarea
        ref={textareaRef}
        id="memo-editor-textarea"
        className="editor-textarea"
        value={content}
        onChange={(e) => onContentChange(e.target.value)}
        onPaste={handlePaste}
        placeholder={
          'Markdownで自由に記入...\n\n例:\n- [[関連メモ]] で内部リンク\n- #循環器 #画像所見 でタグ付け\n- 画像の貼り付け（Cmd+V）・ドラッグ＆ドロップ・下の「画像」ボタンで図や写真を挿入'
        }
        aria-label="メモ本文"
        spellCheck={false}
      />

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
          className="quick-insert-btn quick-insert-btn--image"
          disabled={isUploadingImage}
          onClick={() => fileInputRef.current?.click()}
          title="写真・画像を選択して挿入（ドラッグ＆ドロップ・貼り付けにも対応）"
        >
          {isUploadingImage ? (
            <Loader2 size={13} className="spin" />
          ) : (
            <ImagePlus size={13} />
          )}
          画像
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
