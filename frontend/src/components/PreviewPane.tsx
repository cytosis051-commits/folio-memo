import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Folder, Link2 } from 'lucide-react';
import type { Memo, SyncSettings } from '../types/memo';
import { renderMarkdown } from '../lib/markdown';
import { extractFolderFromContent, stripFolderFrontmatter } from '../lib/folders';
import { resolveImageBlob } from '../lib/images';
import { ImageLightbox } from './ImageLightbox';

interface PreviewPaneProps {
  memo: Memo;
  settings: SyncSettings;
  existingTitlesLower: Set<string>;
  backlinks: Memo[];
  onNavigateWikiLink: (targetTitle: string) => void;
  onSelectTag: (tag: string) => void;
  onSelectFolder: (folder: string) => void;
  onSelectBacklink: (id: string) => void;
}

export const PreviewPane: React.FC<PreviewPaneProps> = ({
  memo,
  settings,
  existingTitlesLower,
  backlinks,
  onNavigateWikiLink,
  onSelectTag,
  onSelectFolder,
  onSelectBacklink,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  const memoFolder = useMemo(() => extractFolderFromContent(memo.content), [memo.content]);
  const cleanBody = useMemo(() => stripFolderFrontmatter(memo.content), [memo.content]);

  const html = useMemo(
    () => renderMarkdown(memo.content, existingTitlesLower),
    [memo.content, existingTitlesLower]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    const createdUrls: string[] = [];

    const imgElements = Array.from(
      container.querySelectorAll<HTMLImageElement>('img[data-image-path]')
    );

    imgElements.forEach((imgEl) => {
      const path = imgEl.getAttribute('data-image-path');
      if (!path) return;

      imgEl.classList.add('memo-image--loading');
      imgEl.classList.remove('memo-image--error');

      void resolveImageBlob(path, settings).then((blob) => {
        if (cancelled) return;
        if (!blob) {
          imgEl.classList.remove('memo-image--loading');
          imgEl.classList.add('memo-image--error');
          imgEl.alt = `${imgEl.alt || path}（画像を読み込めませんでした）`;
          return;
        }
        const objectUrl = URL.createObjectURL(blob);
        createdUrls.push(objectUrl);
        imgEl.src = objectUrl;
        imgEl.classList.remove('memo-image--loading');
      });
    });

    return () => {
      cancelled = true;
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [html, settings]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (target.tagName === 'IMG') {
      const imgEl = target as HTMLImageElement;
      if (imgEl.src && !imgEl.classList.contains('memo-image--error')) {
        e.preventDefault();
        setLightbox({
          src: imgEl.src,
          alt: imgEl.alt || '',
        });
      }
      return;
    }

    const wikiAnchor = target.closest<HTMLElement>('[data-wiki-target]');
    if (wikiAnchor) {
      e.preventDefault();
      const targetTitle = wikiAnchor.getAttribute('data-wiki-target');
      if (targetTitle) {
        onNavigateWikiLink(targetTitle);
      }
      return;
    }

    const tagAnchor = target.closest<HTMLElement>('[data-tag]');
    if (tagAnchor) {
      e.preventDefault();
      const tag = tagAnchor.getAttribute('data-tag');
      if (tag) {
        onSelectTag(tag);
      }
    }
  };

  return (
    <section className="preview-pane" aria-label="Markdownプレビュー">
      <div className="editor-pane-label">
        <span>プレビュー</span>
        <span>[[リンク]] 移動・画像タップで拡大</span>
      </div>

      <div className="preview-scroll">
        <article className="preview-inner">
          {memoFolder && (
            <button
              type="button"
              className="preview-folder-pill"
              onClick={() => onSelectFolder(memoFolder)}
              title={`「${memoFolder}」フォルダで絞り込み`}
            >
              <Folder size={12} />
              <span>{memoFolder.split('/').join(' / ')}</span>
            </button>
          )}

          <h2 className="preview-doc-title">{memo.title || '無題のメモ'}</h2>

          {cleanBody.trim() ? (
            <div
              ref={containerRef}
              id="memo-preview-content"
              className="markdown-body"
              onClick={handleClick}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
              本文はまだありません。エディタから書き始めましょう。
            </p>
          )}

          {backlinks.length > 0 && (
            <div className="backlinks-section" aria-label="バックリンク">
              <h3 className="backlinks-heading">
                <Link2 size={14} />
                バックリンク（{backlinks.length}件のメモから参照）
              </h3>
              <div className="backlinks-list">
                {backlinks.map((bl) => (
                  <button
                    key={bl.id}
                    type="button"
                    className="backlink-chip"
                    onClick={() => onSelectBacklink(bl.id)}
                  >
                    {bl.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </article>
      </div>

      <ImageLightbox
        src={lightbox?.src ?? null}
        alt={lightbox?.alt ?? ''}
        onClose={() => setLightbox(null)}
      />
    </section>
  );
};
