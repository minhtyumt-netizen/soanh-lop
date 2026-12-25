import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, LogOut, X } from 'lucide-react';
import {
  getAccessToken,
  getConfiguredClientId,
  getConfiguredPickerKey,
  hasValidAccessToken,
  revokeAccessToken,
  savePublicClientId,
  savePublicPickerKey,
} from '../services/googleAuth';
import { GoogleAuthorizeButton } from './GoogleAuthorizeButton';

const PROJECT_ID = 'soanh-lop-hs-2026';

export function DriveSettingsModal({
  open,
  connected,
  onClose,
  onStatusChange,
  onError,
}: {
  open: boolean;
  connected: boolean;
  onClose: () => void;
  onStatusChange: (connected: boolean, message?: string) => void;
  onError: (msg: string) => void;
}) {
  const [clientId, setClientId] = useState('');
  const [pickerKey, setPickerKey] = useState('');
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (open) {
      setClientId(getConfiguredClientId());
      setPickerKey(getConfiguredPickerKey());
      setLocalError('');
    }
  }, [open]);

  if (!open) return null;

  const currentOrigin = window.location.origin;

  const copyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(currentOrigin);
      setCopiedOrigin(true);
      window.setTimeout(() => setCopiedOrigin(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSaveAndConnect = async (connectAfter: boolean) => {
    setLocalError('');
    try {
      savePublicClientId(clientId);
      savePublicPickerKey(pickerKey);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
      return;
    }

    if (!connectAfter) {
      onStatusChange(hasValidAccessToken(), 'Đã lưu cấu hình Google Drive.');
      return;
    }

    setBusy(true);
    try {
      await getAccessToken({ interactive: true, prompt: 'consent' });
      onStatusChange(true, 'Đã kết nối Google Drive thành công!');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLocalError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = () => {
    revokeAccessToken();
    onStatusChange(false, 'Đã ngắt kết nối Google Drive (phiên truy cập trong bộ nhớ đã được xóa).');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drive-settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__header">
          <h2 id="drive-settings-title">Kết nối Google Drive (Miễn phí)</h2>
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
          {connected ? (
            <div className="info-box info-box--drive" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <strong>Đã kết nối Google Drive</strong>
                <div style={{ fontSize: '0.8rem', marginTop: 2 }}>
                  Phiên truy cập chỉ lưu tạm trong bộ nhớ trình duyệt, tự xóa khi bạn đóng tab hoặc ngắt kết nối.
                </div>
              </div>
              <button type="button" className="btn btn--danger-outline btn--sm" onClick={handleDisconnect}>
                <LogOut size={15} />
                <span>Ngắt kết nối</span>
              </button>
            </div>
          ) : clientId.trim() ? (
            <div className="info-box info-box--drive" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <strong>Google Drive đã sẵn sàng kết nối</strong>
                <div style={{ fontSize: '0.8rem', marginTop: 2 }}>
                  Bấm nút bên cạnh để đăng nhập Google và bật lưu trữ, tạo thư mục học sinh &amp; link phụ huynh.
                </div>
              </div>
              <GoogleAuthorizeButton
                label={busy ? 'Đang kết nối...' : 'Kết nối Google Drive ngay'}
                onClick={() => handleSaveAndConnect(true)}
                disabled={busy}
              />
            </div>
          ) : (
            <div className="info-box">
              <strong>Lưu trữ miễn phí ngay trên Google Drive của bạn:</strong> Web không cần thẻ thanh toán hay máy chủ riêng. Bạn chỉ cần tạo một mã <em>OAuth Client ID</em> miễn phí (làm 1 lần duy nhất) trong dự án <code>{PROJECT_ID}</code> để cấp quyền cho trình duyệt tạo thư mục và chia sẻ ảnh học sinh.
            </div>
          )}

          <details open={!getConfiguredClientId()} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <summary style={{ cursor: 'pointer', fontSize: '0.86rem', fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 12 }}>
              Cấu hình nâng cao / Đổi OAuth Client ID
            </summary>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <ol className="step-list">
                <li>
                  Bật miễn phí <strong>Google Drive API</strong> (và <strong>Google Picker API</strong> nếu muốn chọn ảnh trực tiếp từ Drive) trong dự án <code>{PROJECT_ID}</code>:{' '}
                  <a
                    href={`https://console.cloud.google.com/apis/library/drive.googleapis.com?project=${PROJECT_ID}&utm_source=antigravity`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Mở Drive API <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />
                  </a>
                  {' · '}
                  <a
                    href={`https://console.cloud.google.com/apis/library/picker.googleapis.com?project=${PROJECT_ID}&utm_source=antigravity`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Mở Picker API <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />
                  </a>
                </li>
                <li>
                  Vào mục <strong>Audience</strong> để thêm email của bạn vào danh sách <em>Test users</em>:{' '}
                  <a
                    href={`https://console.cloud.google.com/auth/audience?project=${PROJECT_ID}&utm_source=antigravity`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Mở Audience <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />
                  </a>
                </li>
                <li>
                  Vào mục <strong>Clients</strong>, bấm <em>Create Client → Web application</em>, thêm địa chỉ sau vào <strong>Authorized JavaScript origins</strong>:{' '}
                  <a
                    href={`https://console.cloud.google.com/auth/clients?project=${PROJECT_ID}&utm_source=antigravity`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Mở Clients <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />
                  </a>
                  <div className="copy-row" style={{ marginTop: 8 }}>
                    <input type="text" readOnly value={currentOrigin} aria-label="Authorized JavaScript origin" />
                    <button type="button" className="btn btn--secondary btn--sm" onClick={copyOrigin}>
                      {copiedOrigin ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedOrigin ? 'Đã chép' : 'Sao chép'}</span>
                    </button>
                  </div>
                </li>
              </ol>

              <div className="field">
                <label htmlFor="google-client-id-input">OAuth Client ID công khai (*.apps.googleusercontent.com)</label>
                <input
                  id="google-client-id-input"
                  type="text"
                  placeholder="Ví dụ: 295915997645-xxxxxxxx.apps.googleusercontent.com"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="google-picker-key-input">API Key cho hộp thoại chọn ảnh Drive (Tùy chọn)</label>
                <input
                  id="google-picker-key-input"
                  type="text"
                  placeholder="Chỉ cần nếu muốn bật hộp thoại Google Picker"
                  value={pickerKey}
                  onChange={(e) => setPickerKey(e.target.value)}
                />
              </div>
            </div>
          </details>

          {localError && (
            <div className="info-box" role="alert" style={{ borderColor: '#f0c2be', background: '#fef3f2', color: '#b42318' }}>
              {localError}
            </div>
          )}
        </div>

        <div className="modal__footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => handleSaveAndConnect(false)}
            disabled={busy}
          >
            Lưu cấu hình
          </button>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
              Đóng
            </button>
            <GoogleAuthorizeButton
              label={busy ? 'Đang kết nối...' : 'Lưu & Kết nối Google Drive'}
              onClick={() => handleSaveAndConnect(true)}
              disabled={busy || !clientId.trim()}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
