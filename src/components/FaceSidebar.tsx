import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import {
  Download,
  FileUp,
  FolderArchive,
  HardDrive,
  ImageOff,
  RefreshCw,
  Search,
  Share2,
} from 'lucide-react';
import type { FaceCluster, FaceFilterMode } from '../types';

export function FaceSidebar({
  faces,
  photoCountByFace,
  unmatchedCount,
  selectedKey,
  searchQuery,
  filterMode,
  threshold,
  isBusy,
  onSelectFace,
  onSelectUnmatched,
  onSearchChange,
  onFilterChange,
  onThresholdChange,
  onRecluster,
  onExportAllZip,
  onExportAllDrive,
  onExportProfiles,
  onImportProfiles,
}: {
  faces: FaceCluster[];
  photoCountByFace: Map<string, number>;
  unmatchedCount: number;
  selectedKey: string | null;
  searchQuery: string;
  filterMode: FaceFilterMode;
  threshold: number;
  isBusy: boolean;
  onSelectFace: (faceId: string) => void;
  onSelectUnmatched: () => void;
  onSearchChange: (val: string) => void;
  onFilterChange: (mode: FaceFilterMode) => void;
  onThresholdChange: (val: number) => void;
  onRecluster: () => void;
  onExportAllZip: () => void;
  onExportAllDrive: () => void;
  onExportProfiles: () => void;
  onImportProfiles: (file: File) => void;
}) {
  const importRef = useRef<HTMLInputElement>(null);

  const namedCount = faces.filter((f) => f.isNamed).length;
  const unnamedCount = faces.length - namedCount;

  const filtered = faces
    .filter((f) => {
      if (filterMode === 'named' && !f.isNamed) return false;
      if (filterMode === 'unnamed' && f.isNamed) return false;
      if (filterMode === 'no-face') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          f.name.toLowerCase().includes(q) || f.studentNote.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (a.isNamed !== b.isNamed) return a.isNamed ? -1 : 1;
      return (photoCountByFace.get(b.id) || 0) - (photoCountByFace.get(a.id) || 0);
    });

  const handleImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onImportProfiles(file);
  };

  return (
    <aside className="sidebar" aria-label="Danh sách khuôn mặt học sinh">
      <div className="sidebar__header">
        <div className="sidebar__title-row">
          <h2 className="sidebar__title">Danh sách khuôn mặt ({faces.length})</h2>
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={handleImport}
            />
            <button
              type="button"
              className="btn btn--ghost btn--icon"
              title="Nhập danh sách khuôn mặt đã lưu (.json)"
              onClick={() => importRef.current?.click()}
            >
              <FileUp size={15} />
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--icon"
              title="Sao lưu danh sách học sinh đã đặt tên (.json)"
              onClick={onExportProfiles}
              disabled={namedCount === 0}
            >
              <Download size={15} />
            </button>
          </div>
        </div>

        <div className="search-input">
          <Search size={15} />
          <input
            type="text"
            placeholder="Tìm tên học sinh..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Tìm tên học sinh"
          />
        </div>

        <div className="filter-tabs" role="tablist">
          <button
            type="button"
            className={`filter-tab ${filterMode === 'all' ? 'filter-tab--active' : ''}`}
            onClick={() => onFilterChange('all')}
          >
            Tất cả ({faces.length})
          </button>
          <button
            type="button"
            className={`filter-tab ${filterMode === 'named' ? 'filter-tab--active' : ''}`}
            onClick={() => onFilterChange('named')}
          >
            Đã đặt tên ({namedCount})
          </button>
          <button
            type="button"
            className={`filter-tab ${filterMode === 'unnamed' ? 'filter-tab--active' : ''}`}
            onClick={() => onFilterChange('unnamed')}
          >
            Chưa đặt ({unnamedCount})
          </button>
          {unmatchedCount > 0 && (
            <button
              type="button"
              className={`filter-tab ${filterMode === 'no-face' ? 'filter-tab--active' : ''}`}
              onClick={() => {
                onFilterChange('no-face');
                onSelectUnmatched();
              }}
            >
              Không thấy mặt ({unmatchedCount})
            </button>
          )}
        </div>
      </div>

      <div className="face-list">
        {filterMode !== 'no-face' &&
          filtered.map((face) => {
            const count = photoCountByFace.get(face.id) || 0;
            const active = selectedKey === face.id;
            return (
              <button
                key={face.id}
                type="button"
                className={`face-item ${active ? 'face-item--active' : ''}`}
                onClick={() => onSelectFace(face.id)}
              >
                {face.avatarDataUrl ? (
                  <img
                    src={face.avatarDataUrl}
                    alt={face.name}
                    className={`face-avatar ${face.isNamed ? 'face-avatar--named' : ''}`}
                  />
                ) : (
                  <div className={`face-avatar face-avatar--placeholder ${face.isNamed ? 'face-avatar--named' : ''}`}>
                    {face.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="face-item__info">
                  <div className="face-item__name">{face.name}</div>
                  <div className="face-item__meta">
                    <span>{count} ảnh</span>
                    {!face.isNamed && <span className="mini-badge mini-badge--unnamed">Chưa đặt tên</span>}
                    {face.driveExportFolderUrl && (
                      <span className="mini-badge mini-badge--drive">
                        <HardDrive size={10} />
                        Drive
                      </span>
                    )}
                    {face.isDriveFolderShared && (
                      <span className="mini-badge mini-badge--drive">
                        <Share2 size={10} />
                        Đã share
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

        {unmatchedCount > 0 && (filterMode === 'all' || filterMode === 'no-face') && !searchQuery.trim() && (
          <button
            type="button"
            className={`face-item ${selectedKey === '__unmatched__' ? 'face-item--active' : ''}`}
            onClick={onSelectUnmatched}
          >
            <div className="face-avatar face-avatar--placeholder">
              <ImageOff size={20} />
            </div>
            <div className="face-item__info">
              <div className="face-item__name">Ảnh chưa nhận diện được</div>
              <div className="face-item__meta">
                <span>{unmatchedCount} ảnh</span>
                <span className="mini-badge mini-badge--unnamed">Xem thủ công</span>
              </div>
            </div>
          </button>
        )}

        {filtered.length === 0 && filterMode !== 'no-face' && (
          <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: '0.83rem', color: 'var(--ink-muted)' }}>
            Không có khuôn mặt nào khớp bộ lọc.
          </div>
        )}
      </div>

      <div className="sidebar__footer">
        <div className="threshold-row">
          <div className="threshold-row__head">
            <span>Độ nhạy gom nhóm</span>
            <strong>{threshold.toFixed(2)}</strong>
          </div>
          <input
            type="range"
            min={0.4}
            max={0.62}
            step={0.02}
            value={threshold}
            onChange={(e) => onThresholdChange(Number(e.target.value))}
          />
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={isBusy || faces.length === 0}
            onClick={onRecluster}
            style={{ marginTop: 2 }}
          >
            <RefreshCw size={13} />
            <span>Phân cụm lại nhóm chưa đặt tên</span>
          </button>
        </div>

        <div className="sidebar__footer-actions">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={isBusy || faces.length === 0}
            onClick={onExportAllZip}
          >
            <FolderArchive size={14} />
            <span>Xuất tất cả ZIP</span>
          </button>
          <button
            type="button"
            className="btn btn--drive btn--sm"
            disabled={isBusy || faces.length === 0}
            onClick={onExportAllDrive}
          >
            <HardDrive size={14} />
            <span>Xuất tất cả Drive</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
