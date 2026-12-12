import React, { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';

interface ImageLightboxProps {
  src: string | null;
  alt: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ src, alt, onClose }) => {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, src]);

  if (!src) return null;

  return (
    <div
      id="image-lightbox"
      className="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="画像の拡大表示"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lightbox-topbar">
        <span className="lightbox-caption">{alt || '画像プレビュー'}</span>
        <div className="lightbox-actions">
          <button
            id="lightbox-zoom-btn"
            type="button"
            className="lightbox-btn"
            onClick={() => setZoomed((z) => !z)}
            title={zoomed ? '画面に合わせる' : '拡大表示'}
            aria-label={zoomed ? '縮小表示' : '拡大表示'}
          >
            {zoomed ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
            <span>{zoomed ? '全体' : '拡大'}</span>
          </button>
          <button
            id="lightbox-close-btn"
            type="button"
            className="lightbox-btn"
            onClick={onClose}
            aria-label="拡大表示を閉じる"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div
        className={`lightbox-stage ${zoomed ? 'lightbox-stage--zoomed' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={src}
          alt={alt}
          className={`lightbox-img ${zoomed ? 'lightbox-img--zoomed' : ''}`}
          onClick={() => setZoomed((z) => !z)}
        />
      </div>
    </div>
  );
};
