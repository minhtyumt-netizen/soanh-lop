import { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { ConfirmDialogState } from '../types';

export function ConfirmDialog({
  dialog,
  onClose,
}: {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);

  if (!dialog) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await dialog.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__header">
          <h2 id="confirm-dialog-title">{dialog.title}</h2>
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            onClick={onClose}
            disabled={busy}
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>
        <div className="modal__body">
          <p>{dialog.description}</p>
          <div className="confirm-meta">
            <div>
              <span>Hành động</span>
              <strong>{dialog.actionLabel}</strong>
            </div>
            <div>
              <span>Đối tượng</span>
              <strong>{dialog.targetLabel}</strong>
            </div>
            <div>
              <span>Phạm vi ảnh hưởng</span>
              <strong>{dialog.affectedCountLabel}</strong>
            </div>
          </div>
        </div>
        <div className="modal__footer">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onClose}
            disabled={busy}
          >
            {dialog.cancelText || 'Hủy'}
          </button>
          <button
            type="button"
            className={`btn ${dialog.destructive ? 'btn--danger' : 'btn--drive'}`}
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy && <Loader2 size={16} className="spin" />}
            <span>{dialog.confirmText || 'Xác nhận'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
