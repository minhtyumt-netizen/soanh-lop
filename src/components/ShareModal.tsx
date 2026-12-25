import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  HardDrive,
  Loader2,
  ShieldOff,
  Share2,
  X,
} from 'lucide-react';
import type { AlbumRecord, FaceCluster, PhotoRecord } from '../types';
import { buildParentShareUrl } from '../services/shareCodec';
import { GoogleAuthorizeButton } from './GoogleAuthorizeButton';

export function ShareModal({
  open,
  album,
  face,
  photos,
  driveConnected,
  isBusy,
  onClose,
  onQuickConnectDrive,
  onOpenDriveSettings,
  onExportToDrive,
  onRequestEnableShare,
  onRequestRevokeShare,
  onUpdateShareMessage,
}: {
  open: boolean;
  album: AlbumRecord;
  face: FaceCluster | null;
  photos: PhotoRecord[];
  driveConnected: boolean;
  isBusy: boolean;
  onClose: () => void;
  onQuickConnectDrive: () => void;
  onOpenDriveSettings: () => void;
  onExportToDrive: () => Promise<void>;
  onRequestEnableShare: (message: string) => void;
  onRequestRevokeShare: () => void;
  onUpdateShareMessage: (message: string) => void;
}) {
  const [message, setMessage] = useState('');
  const [copiedKey, setCopiedKey] = useState<string>('');

  useEffect(() => {
    if (open && face) {
      setMessage(
        face.shareMessage ||
          `Kính gửi ba mẹ, thầy/cô gửi bộ ảnh có mặt bé ${face.name} trong "${album.title}".`
      );
      setCopiedKey('');
    }
  }, [open, face, album.title]);

  if (!open || !face) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const hasExportedFolder = Boolean(face.driveExportFolderId && face.driveExportFolderUrl);
  const exportedIds = face.driveExportedFileIds || [];

  const sharePhotoPairs: Array<[string, string]> = [];
  if (exportedIds.length > 0) {
    exportedIds.forEach((fid, i) => {
      sharePhotoPairs.push([fid, photos[i]?.fileName || `anh_${i + 1}.jpg`]);
    });
  } else {
    for (const p of photos) {
      if (p.driveFileId) sharePhotoPairs.push([p.driveFileId, p.fileName]);
    }
  }

  const webGalleryUrl =
    face.isDriveFolderShared && (face.driveExportFolderId || sharePhotoPairs.length > 0)
      ? buildParentShareUrl({
          s: face.name,
          a: album.title,
          f: face.driveExportFolderId,
          m: message,
          p: sharePhotoPairs.slice(0, 60),
        })
      : '';

  const zaloMessage = face.driveExportFolderUrl
    ? `${message}\n\n📁 Thư mục Google Drive: ${face.driveExportFolderUrl}${
        webGalleryUrl ? `\n🖼️ Xem album đẹp trên web: ${webGalleryUrl}` : ''
      }`
    : '';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__header">
          <h2 id="share-modal-title">Chia sẻ ảnh của {face.name} cho Phụ huynh</h2>
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal__body">
          {!driveConnected && (
            <div className="info-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                Để tạo link chia sẻ riêng trên mạng miễn phí, vui lòng kết nối <strong>Google Drive</strong> của bạn trước.{' '}
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  style={{ padding: '0 4px', height: 'auto', textDecoration: 'underline' }}
                  onClick={() => {
                    onClose();
                    onOpenDriveSettings();
                  }}
                >
                  Cài đặt
                </button>
              </div>
              <GoogleAuthorizeButton
                label="Kết nối Google Drive"
                onClick={onQuickConnectDrive}
                disabled={isBusy}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="share-message-input">Lời nhắn gửi phụ huynh</label>
            <textarea
              id="share-message-input"
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onBlur={() => onUpdateShareMessage(message)}
            />
          </div>

          {!hasExportedFolder ? (
            <div className="info-box">
              <strong>Bước 1/2:</strong> Tạo thư mục Google Drive riêng <code>SoAnh Lop / {album.title} / {face.name}</code> và đưa <strong>{photos.length} ảnh</strong> của em vào đó.
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn--drive"
                  disabled={!driveConnected || isBusy || photos.length === 0}
                  onClick={onExportToDrive}
                >
                  {isBusy ? <Loader2 size={16} className="spin" /> : <HardDrive size={16} />}
                  <span>Xuất {photos.length} ảnh vào thư mục Drive riêng</span>
                </button>
              </div>
            </div>
          ) : !face.isDriveFolderShared ? (
            <div className="info-box info-box--drive">
              <strong>Bước 2/2: Đã có thư mục riêng trên Google Drive!</strong>
              <p style={{ marginTop: 4 }}>
                Bấm nút bên dưới để xác nhận bật quyền xem bằng đường link cho thư mục này và tạo ngay link gửi phụ huynh.
              </p>
              <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!driveConnected || isBusy}
                  onClick={() => onRequestEnableShare(message)}
                >
                  <Share2 size={16} />
                  <span>Bật chia sẻ &amp; tạo link phụ huynh</span>
                </button>
                <a
                  href={face.driveExportFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--secondary"
                >
                  <span>Mở thư mục Drive</span>
                  <ExternalLink size={14} />
                </a>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="info-box info-box--drive">
                <strong>Đã sẵn sàng gửi phụ huynh!</strong> Ai có đường link này mới xem được đúng ảnh trong thư mục của bé <strong>{face.name}</strong>.
              </div>

              <div className="field">
                <label>1. Link thư mục Google Drive riêng của con</label>
                <div className="copy-row">
                  <input type="text" readOnly value={face.driveExportFolderUrl || ''} />
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => copyText('drive', face.driveExportFolderUrl || '')}
                  >
                    {copiedKey === 'drive' ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedKey === 'drive' ? 'Đã chép' : 'Sao chép'}</span>
                  </button>
                  <a
                    href={face.driveExportFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--ghost btn--icon"
                    title="Mở Google Drive"
                  >
                    <ExternalLink size={15} />
                  </a>
                </div>
              </div>

              {webGalleryUrl && (
                <div className="field">
                  <label>2. Link trang Album phụ huynh (giao diện đẹp trên điện thoại)</label>
                  <div className="copy-row">
                    <input type="text" readOnly value={webGalleryUrl} />
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => copyText('web', webGalleryUrl)}
                    >
                      {copiedKey === 'web' ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedKey === 'web' ? 'Đã chép' : 'Sao chép'}</span>
                    </button>
                    <a
                      href={webGalleryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn--ghost btn--icon"
                      title="Xem thử trang phụ huynh"
                    >
                      <ExternalLink size={15} />
                    </a>
                  </div>
                </div>
              )}

              <div className="field">
                <label>3. Tin nhắn mẫu gửi Zalo</label>
                <textarea readOnly rows={4} value={zaloMessage} />
                <div>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => copyText('zalo', zaloMessage)}
                  >
                    {copiedKey === 'zalo' ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedKey === 'zalo' ? 'Đã sao chép tin nhắn' : 'Sao chép tin nhắn gửi Zalo'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal__footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          {face.isDriveFolderShared ? (
            <button
              type="button"
              className="btn btn--danger-outline btn--sm"
              disabled={!driveConnected || isBusy}
              onClick={onRequestRevokeShare}
            >
              <ShieldOff size={14} />
              <span>Thu hồi link chia sẻ</span>
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
