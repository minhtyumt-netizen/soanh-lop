import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  HardDrive,
  Heart,
  X,
} from 'lucide-react';
import type { ParentSharePayload } from '../types';

function PhotoImg({
  driveId,
  alt,
  size = 1000,
}: {
  driveId: string;
  alt: string;
  size?: number;
}) {
  const [attempt, setAttempt] = useState(0);
  const src =
    attempt === 0
      ? `https://lh3.googleusercontent.com/d/${driveId}=w${size}`
      : `https://drive.google.com/thumbnail?id=${driveId}&sz=w${size}`;

  if (attempt >= 2) {
    return (
      <div
        style={{
          height: '100%',
          display: 'grid',
          placeItems: 'center',
          padding: 12,
          textAlign: 'center',
          fontSize: '0.8rem',
          color: 'var(--ink-muted)',
        }}
      >
        Chưa tải được ảnh xem trước. Hãy bấm nút mở thư mục Google Drive ở trên.
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setAttempt((a) => a + 1)}
    />
  );
}

export function ParentGalleryPage({ payload }: { payload: ParentSharePayload | null }) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!payload) return;
    document.title = `Ảnh của ${payload.s} — ${payload.a}`;
    const onKey = (e: KeyboardEvent) => {
      if (lightboxIdx === null) return;
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((i) => (i === null ? null : (i + 1) % payload.p.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((i) =>
          i === null ? null : (i - 1 + payload.p.length) % payload.p.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [payload, lightboxIdx]);

  if (!payload) {
    return (
      <div className="parent-page">
        <main className="empty-state" style={{ margin: 'auto' }}>
          <div className="empty-state__icon">
            <AlertCircle size={26} />
          </div>
          <h3>Đường link album không hợp lệ</h3>
          <p>
            Có thể đường link bị cắt thiếu ký tự khi sao chép. Vui lòng nhờ giáo viên gửi lại đường link đầy đủ nhé.
          </p>
          <a href="#/" className="btn btn--secondary" style={{ textDecoration: 'none', marginTop: 8 }}>
            Quay về SổẢnh Lớp
          </a>
        </main>
      </div>
    );
  }

  const folderUrl = payload.f
    ? `https://drive.google.com/drive/folders/${payload.f}`
    : '';

  return (
    <div className="parent-page">
      <header className="parent-hero">
        <div className="parent-hero__label">
          <Heart size={14} />
          <span>Album ảnh riêng gửi phụ huynh</span>
        </div>
        <h1>{payload.s}</h1>
        <p className="parent-hero__album">
          {payload.a}
          {payload.p.length > 0 ? ` · ${payload.p.length} khoảnh khắc` : ''}
        </p>

        {payload.m && <blockquote className="parent-hero__message">“{payload.m}”</blockquote>}

        <div className="parent-hero__actions">
          {folderUrl && (
            <a
              href={folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--drive"
              style={{ textDecoration: 'none' }}
            >
              <HardDrive size={16} />
              <span>Mở thư mục Google Drive &amp; Tải tất cả</span>
              <ExternalLink size={14} />
            </a>
          )}
        </div>
      </header>

      <main className="parent-grid-wrap">
        {payload.p.length === 0 ? (
          <div className="empty-state">
            <h3>Xem toàn bộ ảnh trên Google Drive</h3>
            <p>Bấm nút “Mở thư mục Google Drive &amp; Tải tất cả” phía trên để xem và tải trọn bộ ảnh của bé.</p>
          </div>
        ) : (
          <div className="parent-grid">
            {payload.p.map(([driveId, fileName], idx) => (
              <article className="parent-photo-card" key={`${driveId}_${idx}`}>
                <div
                  className="parent-photo-card__media"
                  onClick={() => setLightboxIdx(idx)}
                >
                  <PhotoImg driveId={driveId} alt={fileName} size={800} />
                </div>
                <div className="parent-photo-card__footer">
                  <span title={fileName}>{fileName}</span>
                  <a
                    href={`https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--ghost btn--icon"
                    style={{ width: 30, height: 30 }}
                    title="Tải ảnh gốc"
                  >
                    <Download size={15} />
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <footer className="parent-footer">
        Trang chia sẻ ảnh học sinh · Ảnh gốc được lưu trực tiếp trên Google Drive của giáo viên
      </footer>

      {lightboxIdx !== null && payload.p[lightboxIdx] && (
        <div className="lightbox" onClick={() => setLightboxIdx(null)}>
          <div className="lightbox__top" onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: '0.9rem' }}>
              {payload.p[lightboxIdx][1]} ({lightboxIdx + 1}/{payload.p.length})
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <a
                href={`https://drive.google.com/uc?export=download&id=${encodeURIComponent(payload.p[lightboxIdx][0])}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--secondary btn--sm"
                style={{ textDecoration: 'none' }}
              >
                <Download size={14} />
                <span>Tải ảnh gốc</span>
              </a>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                style={{ color: '#fff' }}
                onClick={() => setLightboxIdx(null)}
                aria-label="Đóng"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="lightbox__stage" onClick={(e) => e.stopPropagation()}>
            {payload.p.length > 1 && (
              <button
                type="button"
                className="lightbox__nav lightbox__nav--prev"
                onClick={() =>
                  setLightboxIdx((lightboxIdx - 1 + payload.p.length) % payload.p.length)
                }
                aria-label="Ảnh trước"
              >
                <ChevronLeft size={24} />
              </button>
            )}
            <PhotoImg
              driveId={payload.p[lightboxIdx][0]}
              alt={payload.p[lightboxIdx][1]}
              size={1600}
            />
            {payload.p.length > 1 && (
              <button
                type="button"
                className="lightbox__nav lightbox__nav--next"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % payload.p.length)}
                aria-label="Ảnh sau"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>

          <div className="lightbox__bottom">
            <span style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.85)' }}>
              {payload.s} · {payload.a}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
