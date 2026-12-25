import { useRef, useState } from 'react';
import type { DragEvent, ChangeEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FolderUp,
  HardDrive,
  ImagePlus,
  Loader2,
  ScanFace,
  UploadCloud,
} from 'lucide-react';
import type { FaceCluster, ScanProgress } from '../types';
import { matchPortraitToFaces } from '../services/faceRecognition';

export function UploadScanPanel({
  compact,
  photoCount,
  faceCount,
  driveConnected,
  autoUploadDrive,
  onToggleAutoUploadDrive,
  progress,
  isBusy,
  faces,
  onFilesSelected,
  onPickFromDrive,
  onSelectFace,
  onError,
}: {
  compact: boolean;
  photoCount: number;
  faceCount: number;
  driveConnected: boolean;
  autoUploadDrive: boolean;
  onToggleAutoUploadDrive: (value: boolean) => void;
  progress: ScanProgress;
  isBusy: boolean;
  faces: FaceCluster[];
  onFilesSelected: (files: FileList | File[]) => void;
  onPickFromDrive: () => void;
  onSelectFace: (faceId: string) => void;
  onError: (msg: string) => void;
}) {
  const [dragActive, setDragActive] = useState(false);
  const [showPhotosTip, setShowPhotosTip] = useState(false);
  const [portraitBusy, setPortraitBusy] = useState(false);
  const [portraitModal, setPortraitModal] = useState<{
    avatarDataUrl: string;
    matches: Array<{ face: FaceCluster; distance: number; similarity: number }>;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const portraitInputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (isBusy) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = '';
    }
  };

  const handlePortraitChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (faces.length === 0) {
      onError('Hãy tải và quét ảnh lớp trước khi tìm bằng ảnh chân dung.');
      return;
    }
    setPortraitBusy(true);
    try {
      const result = await matchPortraitToFaces(file, faces);
      setPortraitModal(result);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setPortraitBusy(false);
    }
  };

  return (
    <section className="upload-panel" aria-label="Tải và quét ảnh học sinh">
      <div className="upload-panel__header">
        <div>
          <h1 className="upload-panel__title">Tải ảnh lớp &amp; nhận diện khuôn mặt</h1>
          <p className="upload-panel__subtitle">
            Ảnh được quét khuôn mặt trực tiếp trên trình duyệt của bạn — riêng tư, nhanh chóng và hoàn toàn miễn phí.
          </p>
        </div>
        <div className="upload-stats">
          <div className="stat-chip">
            <span>Tổng ảnh:</span>
            <strong>{photoCount}</strong>
          </div>
          <div className="stat-chip">
            <span>Khuôn mặt:</span>
            <strong>{faceCount}</strong>
          </div>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.zip,application/zip"
        multiple
        hidden
        onChange={handleFileChange}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        hidden
        webkitdirectory=""
        onChange={handleFileChange}
      />
      <input
        ref={portraitInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handlePortraitChange}
      />

      <div
        className={`dropzone ${dragActive ? 'dropzone--active' : ''} ${compact ? 'dropzone--compact' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexDirection: compact ? 'row' : 'column' }}>
          <div className="dropzone__icon">
            <UploadCloud size={compact ? 22 : 26} />
          </div>
          <div>
            <div className="dropzone__title">
              Kéo thả ảnh, cả thư mục, hoặc file .ZIP tải từ Google Photos vào đây
            </div>
            <div className="dropzone__hint">
              Hỗ trợ JPG, PNG, WebP và file nén .ZIP (tự bỏ qua tệp hệ thống &amp; file .json của Google Photos)
            </div>
          </div>
        </div>

        <div className="dropzone__actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={16} />
            <span>Chọn ảnh / .ZIP</span>
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={isBusy}
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderUp size={16} />
            <span>Chọn thư mục</span>
          </button>
          <button
            type="button"
            className="btn btn--drive"
            disabled={isBusy}
            onClick={onPickFromDrive}
          >
            <HardDrive size={16} />
            <span>Chọn từ Google Drive</span>
          </button>
          {faces.length > 0 && (
            <button
              type="button"
              className="btn btn--secondary"
              disabled={isBusy || portraitBusy}
              onClick={() => portraitInputRef.current?.click()}
            >
              {portraitBusy ? <Loader2 size={16} className="spin" /> : <ScanFace size={16} />}
              <span>Tìm bằng ảnh chân dung</span>
            </button>
          )}
        </div>
      </div>

      <div className="upload-options">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={driveConnected && autoUploadDrive}
            disabled={!driveConnected || isBusy}
            onChange={(e) => onToggleAutoUploadDrive(e.target.checked)}
          />
          <span>
            {driveConnected
              ? 'Tự động lưu ảnh gốc lên Google Drive (thư mục SoAnh Lop) sau khi quét'
              : 'Kết nối Google Drive ở góc trên để bật tự động lưu trữ & tạo link chia sẻ phụ huynh'}
          </span>
        </label>

        <button
          type="button"
          className="btn btn--ghost btn--sm"
          aria-expanded={showPhotosTip}
          onClick={() => setShowPhotosTip((v) => !v)}
        >
          <span>Cách lấy ảnh từ Google Photos (.zip)</span>
          {showPhotosTip ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {showPhotosTip && (
        <div className="photos-tip">
          <strong>Vì Google đã dừng cho phép ứng dụng bên thứ ba tự đọc toàn bộ album Google Photos (từ 31/03/2025):</strong>
          <ol>
            <li>Mở album lớp trên <strong>Google Photos</strong>, chọn tất cả ảnh (hoặc bấm menu <code>⋮ → Tải tất cả</code>) để tải về 1 file <code>.zip</code>.</li>
            <li>Thả thẳng file <code>.zip</code> đó vào khung phía trên — web sẽ tự giải nén, nhận diện khuôn mặt từng học sinh, gom nhóm và lưu/xuất thư mục riêng lên <strong>Google Drive</strong> cho bạn.</li>
          </ol>
        </div>
      )}

      {progress.phase !== 'idle' && progress.phase !== 'done' && (
        <div className="progress-card" role="status" aria-live="polite">
          <div className="progress-card__top">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Loader2 size={15} className="spin" />
              {progress.message}
            </span>
            <span>{progress.percent}%</span>
          </div>
          <div className="progress-bar">
            <div className="progress-bar__fill" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}

      {portraitModal && (
        <div className="modal-backdrop" onClick={() => setPortraitModal(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="portrait-match-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal__header">
              <h2 id="portrait-match-title">Kết quả tìm bằng ảnh chân dung</h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setPortraitModal(null)}
              >
                Đóng
              </button>
            </div>
            <div className="modal__body">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <img
                  src={portraitModal.avatarDataUrl}
                  alt="Ảnh chân dung mẫu"
                  className="face-avatar face-avatar--lg"
                />
                <div style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                  Chọn khuôn mặt giống nhất bên dưới để mở ngay toàn bộ ảnh của học sinh đó.
                </div>
              </div>
              <div className="merge-list">
                {portraitModal.matches.slice(0, 6).map(({ face, similarity }) => (
                  <div className="merge-item" key={face.id}>
                    <img src={face.avatarDataUrl} alt={face.name} className="face-avatar" />
                    <div className="merge-item__info">
                      <div className="face-item__name">{face.name}</div>
                      <div className="face-item__meta">
                        <span>Độ giống ước tính: <strong>{similarity}%</strong></span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => {
                        onSelectFace(face.id);
                        setPortraitModal(null);
                      }}
                    >
                      Xem ảnh
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
