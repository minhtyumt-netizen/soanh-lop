import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FolderArchive,
  GitMerge,
  HardDrive,
  Loader2,
  ScanFace,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { FaceCluster, PhotoRecord } from '../types';
import { euclideanDistance, similarityPercent } from '../services/faceRecognition';

export function FaceDetailView({
  face,
  isUnmatchedView,
  photos,
  allFaces,
  photoUrls,
  showBoxes,
  isBusy,
  onToggleShowBoxes,
  onUpdateFaceMeta,
  onChooseAvatar,
  onMergeFace,
  onDeleteFace,
  onRemovePhotoFromFace,
  onAssignPhotoToFace,
  onDeletePhoto,
  onExportFaceZip,
  onExportFaceDrive,
  onOpenShareModal,
  onDownloadSinglePhoto,
}: {
  face: FaceCluster | null;
  isUnmatchedView: boolean;
  photos: PhotoRecord[];
  allFaces: FaceCluster[];
  photoUrls: Map<string, string>;
  showBoxes: boolean;
  isBusy: boolean;
  onToggleShowBoxes: (val: boolean) => void;
  onUpdateFaceMeta: (faceId: string, patch: Partial<Pick<FaceCluster, 'name' | 'studentNote' | 'isNamed'>>) => void;
  onChooseAvatar: (faceId: string, dataUrl: string) => void;
  onMergeFace: (sourceFaceId: string, targetFaceId: string) => void;
  onDeleteFace: (faceId: string) => void;
  onRemovePhotoFromFace: (photoId: string, faceId: string) => void;
  onAssignPhotoToFace: (photoId: string, targetFaceId: string) => void;
  onDeletePhoto: (photoId: string) => void;
  onExportFaceZip: () => void;
  onExportFaceDrive: () => void;
  onOpenShareModal: () => void;
  onDownloadSinglePhoto: (photo: PhotoRecord) => void;
}) {
  const [nameDraft, setNameDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    setNameDraft(face?.name || '');
    setNoteDraft(face?.studentNote || '');
    setLightboxIdx(null);
  }, [face?.id, face?.name, face?.studentNote, isUnmatchedView]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((i) => (i === null ? null : (i + 1) % photos.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((i) => (i === null ? null : (i - 1 + photos.length) % photos.length));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, photos.length]);

  const mergeCandidates = useMemo(() => {
    if (!face) return [];
    return allFaces
      .filter((f) => f.id !== face.id)
      .map((f) => {
        const dist = euclideanDistance(face.descriptor, f.descriptor);
        return { face: f, dist, similarity: similarityPercent(dist) };
      })
      .sort((a, b) => a.dist - b.dist);
  }, [face, allFaces]);

  const avatarChoices = useMemo(() => {
    if (!face) return [];
    const urls: string[] = [];
    for (const p of photos) {
      for (const d of p.detections) {
        if (d.faceId === face.id && d.avatarDataUrl) {
          urls.push(d.avatarDataUrl);
        }
      }
    }
    return urls;
  }, [face, photos]);

  const commitName = () => {
    if (!face) return;
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === face.name) {
      setNameDraft(face.name);
      return;
    }
    const autoNamed = !/^Khuôn mặt #\d+$/.test(trimmed);
    onUpdateFaceMeta(face.id, { name: trimmed, isNamed: autoNamed });
  };

  const commitNote = () => {
    if (!face) return;
    if (noteDraft.trim() === face.studentNote) return;
    onUpdateFaceMeta(face.id, { studentNote: noteDraft.trim() });
  };

  if (!face && !isUnmatchedView) {
    return (
      <div className="detail-card">
        <div className="empty-state">
          <div className="empty-state__icon">
            <ScanFace size={26} />
          </div>
          <h3>Chọn một khuôn mặt bên trái</h3>
          <p>
            Nhấp vào bất kỳ học sinh nào để xem tất cả ảnh có mặt bạn đó, đổi tên, xuất thư mục ZIP/Google Drive hoặc tạo link gửi riêng cho phụ huynh.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section className="detail-card">
      <div className="detail-header">
        {isUnmatchedView ? (
          <div>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem' }}>
              Ảnh chưa nhận diện được khuôn mặt
            </h2>
            <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem', marginTop: 4 }}>
              Những ảnh chụp quá xa, góc nghiêng gắt hoặc quay lưng. Bạn có thể gán thủ công cho từng học sinh ngay bên dưới.
            </p>
          </div>
        ) : face ? (
          <>
            <div className="detail-identity">
              <div className="detail-avatar-wrap">
                {face.avatarDataUrl ? (
                  <img
                    src={face.avatarDataUrl}
                    alt={face.name}
                    className={`face-avatar face-avatar--lg ${face.isNamed ? 'face-avatar--named' : ''}`}
                  />
                ) : (
                  <div className="face-avatar face-avatar--lg face-avatar--placeholder">
                    {face.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                {avatarChoices.length > 1 && (
                  <button
                    type="button"
                    className="avatar-edit-btn"
                    title="Chọn ảnh đại diện khác"
                    onClick={() => setShowAvatarModal(true)}
                  >
                    <Camera size={13} />
                  </button>
                )}
              </div>

              <div className="detail-name-block">
                <div className="name-edit-row">
                  <input
                    className="name-input"
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={commitName}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                    aria-label="Tên học sinh"
                    placeholder="Nhập tên học sinh..."
                  />
                  {!face.isNamed && (
                    <span className="mini-badge mini-badge--unnamed">Nhấp để đặt tên</span>
                  )}
                </div>
                <input
                  className="note-input"
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onBlur={commitNote}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                  aria-label="Ghi chú học sinh"
                  placeholder="Thêm ghi chú (vd: Tổ 2, SĐT phụ huynh...)"
                />
                <div className="detail-meta-row">
                  <span><strong>{photos.length}</strong> ảnh xuất hiện</span>
                  {face.driveExportFolderUrl && (
                    <a
                      href={face.driveExportFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mini-badge mini-badge--drive"
                      style={{ textDecoration: 'none' }}
                    >
                      <HardDrive size={11} />
                      <span>Mở thư mục Drive</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                  {face.isDriveFolderShared && (
                    <span className="mini-badge mini-badge--drive">
                      <Share2 size={11} />
                      <span>Đã bật link chia sẻ phụ huynh</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="detail-actions">
              <button
                type="button"
                className="btn btn--primary"
                disabled={isBusy || photos.length === 0}
                onClick={onOpenShareModal}
              >
                <Share2 size={16} />
                <span>Chia sẻ cho Phụ huynh</span>
              </button>
              <button
                type="button"
                className="btn btn--drive"
                disabled={isBusy || photos.length === 0}
                onClick={onExportFaceDrive}
              >
                {isBusy ? <Loader2 size={16} className="spin" /> : <HardDrive size={16} />}
                <span>Xuất thư mục Drive</span>
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={isBusy || photos.length === 0}
                onClick={onExportFaceZip}
              >
                <FolderArchive size={16} />
                <span>Tải thư mục (.ZIP)</span>
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={isBusy || allFaces.length < 2}
                onClick={() => setShowMergeModal(true)}
              >
                <GitMerge size={16} />
                <span>Gộp khuôn mặt</span>
              </button>
              <button
                type="button"
                className="btn btn--danger-outline btn--sm"
                disabled={isBusy}
                onClick={() => onDeleteFace(face.id)}
                title="Xóa nhóm khuôn mặt này (không xóa ảnh gốc)"
              >
                <Trash2 size={14} />
                <span>Xóa nhóm</span>
              </button>
            </div>
          </>
        ) : null}
      </div>

      <div className="detail-toolbar">
        <span>
          {photos.length} ảnh{!isUnmatchedView && face ? ` của ${face.name}` : ' chưa gắn học sinh'}
        </span>
        {!isUnmatchedView && (
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showBoxes}
              onChange={(e) => onToggleShowBoxes(e.target.checked)}
            />
            <span>Hiện khung nhận diện khuôn mặt</span>
          </label>
        )}
      </div>

      {photos.length === 0 ? (
        <div className="empty-state">
          <p>Chưa có ảnh nào trong danh sách này.</p>
        </div>
      ) : (
        <div className="photo-grid">
          {photos.map((photo, idx) => {
            const url = photoUrls.get(photo.id);
            return (
              <article className="photo-card" key={photo.id}>
                <div className="photo-card__media" onClick={() => setLightboxIdx(idx)}>
                  {url ? (
                    <img src={url} alt={photo.fileName} className="photo-card__img" loading="lazy" />
                  ) : photo.driveFileId ? (
                    <img
                      src={`https://lh3.googleusercontent.com/d/${photo.driveFileId}=w600`}
                      alt={photo.fileName}
                      className="photo-card__img"
                      loading="lazy"
                    />
                  ) : (
                    <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: 'var(--ink-muted)', fontSize: '0.8rem' }}>
                      Đang tải ảnh...
                    </div>
                  )}

                  {showBoxes &&
                    !isUnmatchedView &&
                    photo.detections.map((d) => {
                      const isTarget = face && d.faceId === face.id;
                      return (
                        <div
                          key={d.id}
                          className={`face-box-overlay ${isTarget ? 'face-box-overlay--selected' : ''}`}
                          style={{
                            left: `${d.box.x * 100}%`,
                            top: `${d.box.y * 100}%`,
                            width: `${d.box.width * 100}%`,
                            height: `${d.box.height * 100}%`,
                          }}
                        />
                      );
                    })}
                </div>

                <div className="photo-card__footer">
                  <div className="photo-card__name" title={photo.fileName}>
                    {photo.fileName}
                  </div>
                  <div className="photo-card__actions">
                    {isUnmatchedView ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
                        <UserPlus size={13} color="var(--ink-muted)" />
                        <select
                          defaultValue=""
                          aria-label="Gán cho học sinh"
                          style={{
                            flex: 1,
                            fontSize: '0.75rem',
                            padding: '3px 6px',
                            borderRadius: 6,
                            border: '1px solid var(--border)',
                            background: '#fff',
                          }}
                          onChange={(e) => {
                            if (e.target.value) {
                              onAssignPhotoToFace(photo.id, e.target.value);
                              e.target.value = '';
                            }
                          }}
                        >
                          <option value="">Gán vào em...</option>
                          {allFaces.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        <button
                          type="button"
                          className="btn btn--ghost btn--icon"
                          style={{ width: 28, height: 28 }}
                          title="Tải ảnh này"
                          onClick={() => onDownloadSinglePhoto(photo)}
                        >
                          <Download size={14} />
                        </button>
                        {photo.driveWebViewLink && (
                          <a
                            href={photo.driveWebViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn--ghost btn--icon"
                            style={{ width: 28, height: 28 }}
                            title="Mở trên Google Drive"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      {!isUnmatchedView && face && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          style={{ height: 26, padding: '0 7px', fontSize: '0.73rem', color: 'var(--danger)' }}
                          onClick={() => onRemovePhotoFromFace(photo.id, face.id)}
                          title="Gỡ ảnh này khỏi học sinh (không xóa ảnh gốc)"
                        >
                          Gỡ
                        </button>
                      )}
                      {isUnmatchedView && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--icon"
                          style={{ width: 28, height: 28, color: 'var(--danger)' }}
                          onClick={() => onDeletePhoto(photo.id)}
                          title="Xóa ảnh khỏi bộ nhớ trình duyệt"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Merge Modal */}
      {showMergeModal && face && (
        <div className="modal-backdrop" onClick={() => setShowMergeModal(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="merge-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal__header">
              <h2 id="merge-modal-title">Gộp “{face.name}” với khuôn mặt khác</h2>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                onClick={() => setShowMergeModal(false)}
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal__body">
              <p style={{ fontSize: '0.85rem', color: 'var(--ink-secondary)' }}>
                Toàn bộ ảnh của <strong>{face.name}</strong> sẽ được gộp chung vào hồ sơ bạn chọn (sắp xếp theo độ giống cao nhất).
              </p>
              <div className="merge-list">
                {mergeCandidates.map(({ face: target, similarity }) => (
                  <div className="merge-item" key={target.id}>
                    <img src={target.avatarDataUrl} alt={target.name} className="face-avatar" />
                    <div className="merge-item__info">
                      <div className="face-item__name">{target.name}</div>
                      <div className="face-item__meta">
                        <span>Độ giống: <strong>{similarity}%</strong></span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => {
                        onMergeFace(face.id, target.id);
                        setShowMergeModal(false);
                      }}
                    >
                      Gộp vào đây
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Avatar Picker Modal */}
      {showAvatarModal && face && (
        <div className="modal-backdrop" onClick={() => setShowAvatarModal(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="avatar-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal__header">
              <h2 id="avatar-modal-title">Chọn ảnh đại diện cho {face.name}</h2>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                onClick={() => setShowAvatarModal(false)}
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal__body">
              <div className="avatar-picker-grid">
                {avatarChoices.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`avatar-picker-btn ${face.avatarDataUrl === url ? 'avatar-picker-btn--selected' : ''}`}
                    onClick={() => {
                      onChooseAvatar(face.id, url);
                      setShowAvatarModal(false);
                    }}
                  >
                    <img src={url} alt={`Mẫu ${idx + 1}`} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxIdx !== null && photos[lightboxIdx] && (
        <div className="lightbox" onClick={() => setLightboxIdx(null)}>
          <div className="lightbox__top" onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: '0.9rem' }}>
              {photos[lightboxIdx].fileName} ({lightboxIdx + 1}/{photos.length})
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => onDownloadSinglePhoto(photos[lightboxIdx])}
              >
                <Download size={14} />
                <span>Tải ảnh</span>
              </button>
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
            {photos.length > 1 && (
              <button
                type="button"
                className="lightbox__nav lightbox__nav--prev"
                onClick={() =>
                  setLightboxIdx((lightboxIdx - 1 + photos.length) % photos.length)
                }
                aria-label="Ảnh trước"
              >
                <ChevronLeft size={24} />
              </button>
            )}
            <img
              src={
                photoUrls.get(photos[lightboxIdx].id) ||
                (photos[lightboxIdx].driveFileId
                  ? `https://lh3.googleusercontent.com/d/${photos[lightboxIdx].driveFileId}=w1400`
                  : '')
              }
              alt={photos[lightboxIdx].fileName}
            />
            {photos.length > 1 && (
              <button
                type="button"
                className="lightbox__nav lightbox__nav--next"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % photos.length)}
                aria-label="Ảnh sau"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>

          <div className="lightbox__bottom" onClick={(e) => e.stopPropagation()}>
            {!isUnmatchedView && face && (
              <span style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.82)' }}>
                Học sinh: <strong>{face.name}</strong>
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
