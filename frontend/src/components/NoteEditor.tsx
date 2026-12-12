import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import type { Memo, SyncSettings } from '../types/memo';
import {
  parseNoteContent,
  serializeNoteContent,
  type NoteImageAttachment,
} from '../lib/notes';
import { resolveImageBlob } from '../lib/images';
import { ImageLightbox } from './ImageLightbox';

interface NoteEditorProps {
  memo: Memo;
  settings: SyncSettings;
  isUploadingImage: boolean;
  onTitleChange: (nextTitle: string) => void;
  onContentChange: (nextContent: string) => void;
  onUploadImages: (files: File[]) => Promise<NoteImageAttachment[]>;
}

interface AttachmentTileProps {
  attachment: NoteImageAttachment;
  settings: SyncSettings;
  onOpen: (src: string, alt: string) => void;
  onRemove: (path: string) => void;
}

const AttachmentTile: React.FC<AttachmentTileProps> = ({
  attachment,
  settings,
  onOpen,
  onRemove,
}) => {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setSrc(null);
    setFailed(false);

    void resolveImageBlob(attachment.path, settings).then((blob) => {
      if (cancelled) return;
      if (!blob) {
        setFailed(true);
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [attachment.path, settings]);

  return (
    <div className="note-photo-card" data-photo-path={attachment.path}>
      {src ? (
        <button
          type="button"
          className="note-photo-trigger"
          onClick={() => onOpen(src, attachment.alt)}
          aria-label={`${attachment.alt}を拡大表示`}
        >
          <img src={src} alt={attachment.alt} className="note-photo-img" loading="lazy" />
        </button>
      ) : failed ? (
        <div className="note-photo-placeholder note-photo-placeholder--error">
          画像を読み込めませんでした
        </div>
      ) : (
        <div className="note-photo-placeholder note-photo-placeholder--loading" />
      )}

      <button
        type="button"
        className="note-photo-remove-btn"
        onClick={() => onRemove(attachment.path)}
        title="この写真をメモから外す"
        aria-label="写真を削除"
      >
        <X size={14} />
      </button>
    </div>
  );
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  memo,
  settings,
  isUploadingImage,
  onTitleChange,
  onContentChange,
  onUploadImages,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  const { text, images } = useMemo(() => parseNoteContent(memo.content), [memo.content]);

  // テキスト量に合わせて textarea の高さを自然伸縮（スクロールは親ページ1本に統一）
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 260)}px`;
  }, [text, memo.id]);

  const handleTextChange = (nextText: string) => {
    onContentChange(serializeNoteContent(nextText, images));
  };

  const handleRemoveImage = (targetPath: string) => {
    const nextImages = images.filter((img) => img.path !== targetPath);
    onContentChange(serializeNoteContent(text, nextImages));
  };

  const processImageFiles = async (rawFiles: File[]) => {
    const imageFiles = rawFiles.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const added = await onUploadImages(imageFiles);
    if (added.length > 0) {
      const existingPaths = new Set(images.map((i) => i.path));
      const merged = [...images, ...added.filter((a) => !existingPaths.has(a.path))];
      onContentChange(serializeNoteContent(text, merged));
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
      className={`note-surface ${isDraggingImage ? 'note-surface--dragging' : ''}`}
      aria-label="メモ編集"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="note-scroll">
        <div className="note-inner">
          <div className="note-meta-line">
            <span>{formatDateTime(memo.updatedAt)}</span>
            <span className="note-meta-sep">・</span>
            <span>{text.length.toLocaleString()} 文字</span>
            {images.length > 0 && (
              <>
                <span className="note-meta-sep">・</span>
                <span>写真 {images.length}枚</span>
              </>
            )}
            {isUploadingImage && (
              <span className="upload-status-inline">
                <Loader2 size={12} className="spin" />
                写真を保存中...
              </span>
            )}
          </div>

          <input
            id="memo-title-input"
            type="text"
            className="note-title-input"
            value={memo.title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="タイトル"
            aria-label="メモタイトル"
          />

          <textarea
            ref={textareaRef}
            id="memo-editor-textarea"
            className="note-body-textarea"
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            onPaste={handlePaste}
            placeholder="メモを入力...（#タグ を書くと一覧で絞り込めます）"
            aria-label="メモ本文"
            rows={10}
          />

          {images.length > 0 && (
            <div className="note-photos-section" aria-label="添付写真">
              <div className="note-photo-grid">
                {images.map((img) => (
                  <AttachmentTile
                    key={img.path}
                    attachment={img}
                    settings={settings}
                    onOpen={(src, alt) => setLightbox({ src, alt })}
                    onRemove={handleRemoveImage}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {isDraggingImage && (
        <div className="editor-drop-overlay" aria-hidden="true">
          <ImagePlus size={28} />
          <span>ここにドロップして写真を添付</span>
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

      <footer className="note-footer-bar">
        <button
          id="insert-image-btn"
          type="button"
          className="photo-add-btn"
          disabled={isUploadingImage}
          onClick={() => fileInputRef.current?.click()}
        >
          {isUploadingImage ? <Loader2 size={16} className="spin" /> : <ImagePlus size={16} />}
          写真を追加
        </button>
        <span className="note-footer-hint">写真の貼り付け（Cmd+V）・ドラッグ＆ドロップにも対応</span>
      </footer>

      <ImageLightbox
        src={lightbox?.src ?? null}
        alt={lightbox?.alt ?? ''}
        onClose={() => setLightbox(null)}
      />
    </section>
  );
};
