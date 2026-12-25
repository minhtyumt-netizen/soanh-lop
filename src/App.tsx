import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FolderPlus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AlbumRecord,
  ConfirmDialogState,
  FaceCluster,
  FaceFilterMode,
  PhotoRecord,
  ScanProgress,
} from './types';
import {
  assignDetectionsToClusters,
  extractFacesFromBlob,
  loadFaceModels,
  reclusterUnnamedFaces,
  unpackUploadedFiles,
} from './services/faceRecognition';
import {
  ensureAlbumFolder,
  exportStudentFolderToDrive,
  fetchDriveFileBlob,
  grantAnyoneReaderPermissions,
  openDriveImagePicker,
  revokeAnyoneReaderPermissions,
  uploadImageToDrive,
} from './services/driveService';
import {
  getAccessToken,
  hasValidAccessToken,
  initGoogleAuth,
  isGoogleClientConfigured,
  subscribeGoogleAuth,
} from './services/googleAuth';
import { exportAllFacesZip, exportSingleFaceZip } from './services/zipExport';
import {
  exportStudentProfilesJson,
  getPhotoBlob,
  loadWorkspaceSnapshot,
  parseStudentProfilesJson,
  putPhotoBlob,
  saveWorkspaceRecords,
} from './services/workspaceDb';
import { decodeParentShareHash } from './services/shareCodec';
import { UploadScanPanel } from './components/UploadScanPanel';
import { FaceSidebar } from './components/FaceSidebar';
import { FaceDetailView } from './components/FaceDetailView';
import { DriveSettingsModal } from './components/DriveSettingsModal';
import { ShareModal } from './components/ShareModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GoogleAuthorizeButton } from './components/GoogleAuthorizeButton';
import { ParentGalleryPage } from './components/ParentGalleryPage';

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function createDefaultAlbum(): AlbumRecord {
  const now = Date.now();
  return {
    id: uid('alb'),
    title: 'Album lớp học 2026',
    className: 'Lớp của tôi',
    threshold: 0.5,
    createdAt: now,
    updatedAt: now,
  };
}

function TeacherWorkspace() {
  const [albums, setAlbums] = useState<AlbumRecord[]>([]);
  const [activeAlbumId, setActiveAlbumId] = useState<string>('');
  const [faces, setFaces] = useState<FaceCluster[]>([]);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FaceFilterMode>('all');
  const [showBoxes, setShowBoxes] = useState(true);
  const [mobilePane, setMobilePane] = useState<'faces' | 'photos'>('faces');

  const [driveConnected, setDriveConnected] = useState(hasValidAccessToken());
  const [autoUploadDrive, setAutoUploadDrive] = useState(false);
  const [showDriveSettings, setShowDriveSettings] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showNewAlbumModal, setShowNewAlbumModal] = useState(false);
  const [newAlbumTitle, setNewAlbumTitle] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const [progress, setProgress] = useState<ScanProgress>({
    phase: 'idle',
    message: '',
    current: 0,
    total: 0,
    percent: 0,
  });
  const [banner, setBanner] = useState<{ type: 'error' | 'warning' | 'success'; text: string } | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [loadedDb, setLoadedDb] = useState(false);

  const photoUrlsRef = useRef<Map<string, string>>(new Map());
  const [photoUrls, setPhotoUrls] = useState<Map<string, string>>(new Map());

  const showError = useCallback((text: string) => {
    setBanner({ type: 'error', text });
  }, []);

  const showSuccess = useCallback((text: string) => {
    setBanner({ type: 'success', text });
  }, []);

  const handleQuickConnectDrive = useCallback(async () => {
    if (!isGoogleClientConfigured()) {
      setShowDriveSettings(true);
      return;
    }
    setBanner(null);
    try {
      await getAccessToken({ interactive: true });
      setDriveConnected(true);
      showSuccess('Đã kết nối Google Drive thành công!');
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  }, [showError, showSuccess]);

  const ensureDriveConnected = useCallback(async (): Promise<boolean> => {
    if (hasValidAccessToken()) {
      setDriveConnected(true);
      return true;
    }
    if (!isGoogleClientConfigured()) {
      setShowDriveSettings(true);
      return false;
    }
    try {
      await getAccessToken({ interactive: true });
      setDriveConnected(true);
      return true;
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [showError]);

  // Init Google Auth listener (in-memory token only)
  useEffect(() => {
    const tryInit = () => {
      if (isGoogleClientConfigured() && window.google?.accounts?.oauth2) {
        initGoogleAuth();
      }
    };
    tryInit();
    const timer = window.setTimeout(tryInit, 1200);
    const unsub = subscribeGoogleAuth((connected) => setDriveConnected(connected));
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, []);

  // Load workspace snapshot from IndexedDB
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const snap = await loadWorkspaceSnapshot();
        if (!alive) return;
        if (snap.albums.length === 0) {
          const initial = createDefaultAlbum();
          await saveWorkspaceRecords({ albums: [initial] });
          setAlbums([initial]);
          setActiveAlbumId(initial.id);
        } else {
          setAlbums(snap.albums);
          setActiveAlbumId(snap.albums[0].id);
        }
        setFaces(snap.faces);
        setPhotos(snap.photos);
      } catch (err) {
        if (alive) {
          showError(`Không thể đọc dữ liệu đã lưu trên trình duyệt: ${err instanceof Error ? err.message : String(err)}`);
        }
      } finally {
        if (alive) setLoadedDb(true);
      }
    })();

    return () => {
      alive = false;
      for (const url of photoUrlsRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      photoUrlsRef.current.clear();
    };
  }, [showError]);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.id === activeAlbumId) || albums[0] || null,
    [albums, activeAlbumId]
  );

  const albumFaces = useMemo(
    () => (activeAlbum ? faces.filter((f) => f.albumId === activeAlbum.id) : []),
    [faces, activeAlbum]
  );

  const albumPhotos = useMemo(
    () => (activeAlbum ? photos.filter((p) => p.albumId === activeAlbum.id) : []),
    [photos, activeAlbum]
  );

  const photoCountByFace = useMemo(() => {
    const counts = new Map<string, number>();
    for (const face of albumFaces) counts.set(face.id, 0);
    for (const p of albumPhotos) {
      const seen = new Set<string>();
      for (const d of p.detections) seen.add(d.faceId);
      for (const fid of p.manualFaceIds) seen.add(fid);
      for (const fid of seen) {
        counts.set(fid, (counts.get(fid) || 0) + 1);
      }
    }
    return counts;
  }, [albumFaces, albumPhotos]);

  const unmatchedPhotos = useMemo(
    () =>
      albumPhotos.filter(
        (p) => p.detections.length === 0 && p.manualFaceIds.length === 0
      ),
    [albumPhotos]
  );

  const selectedFace = useMemo(
    () =>
      selectedKey && selectedKey !== '__unmatched__'
        ? albumFaces.find((f) => f.id === selectedKey) || null
        : null,
    [albumFaces, selectedKey]
  );

  const isUnmatchedView = selectedKey === '__unmatched__';

  const displayedPhotos = useMemo(() => {
    if (isUnmatchedView) return unmatchedPhotos;
    if (!selectedFace) return [];
    return albumPhotos.filter(
      (p) =>
        p.detections.some((d) => d.faceId === selectedFace.id) ||
        p.manualFaceIds.includes(selectedFace.id)
    );
  }, [isUnmatchedView, unmatchedPhotos, selectedFace, albumPhotos]);

  // Ensure default selection when album loads
  useEffect(() => {
    if (!selectedKey && albumFaces.length > 0) {
      setSelectedKey(albumFaces[0].id);
    } else if (
      selectedKey &&
      selectedKey !== '__unmatched__' &&
      !albumFaces.some((f) => f.id === selectedKey)
    ) {
      setSelectedKey(albumFaces[0]?.id || (unmatchedPhotos.length > 0 ? '__unmatched__' : null));
    }
  }, [albumFaces, unmatchedPhotos.length, selectedKey]);

  // Load Object URLs for visible photos from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let changed = false;
      for (const p of displayedPhotos) {
        if (photoUrlsRef.current.has(p.id)) continue;
        const blob = await getPhotoBlob(p.id);
        if (cancelled) return;
        if (blob) {
          photoUrlsRef.current.set(p.id, URL.createObjectURL(blob));
          changed = true;
        }
      }
      if (changed && !cancelled) {
        setPhotoUrls(new Map(photoUrlsRef.current));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [displayedPhotos]);

  const getBlobForPhoto = useCallback(async (photo: PhotoRecord): Promise<Blob | null> => {
    const local = await getPhotoBlob(photo.id);
    if (local) return local;
    if (photo.driveFileId) {
      try {
        const remote = await fetchDriveFileBlob(photo.driveFileId);
        await putPhotoBlob(photo.id, remote);
        return remote;
      } catch {
        return null;
      }
    }
    return null;
  }, []);

  const isBusy =
    isWorking ||
    (progress.phase !== 'idle' && progress.phase !== 'done');

  const processImageEntries = async (
    entries: Array<{ fileName: string; blob: Blob; mimeType: string; driveFileId?: string; driveWebViewLink?: string }>
  ) => {
    if (!activeAlbum || entries.length === 0) return;

    setBanner(null);
    setProgress({
      phase: 'loading-model',
      message: 'Đang chuẩn bị AI nhận diện khuôn mặt...',
      current: 0,
      total: entries.length,
      percent: 5,
    });

    try {
      await loadFaceModels((message) => {
        setProgress({
          phase: 'loading-model',
          message,
          current: 0,
          total: entries.length,
          percent: 10,
        });
      });

      const scanned: Array<{
        photoId: string;
        fileName: string;
        blob: Blob;
        mimeType: string;
        width: number;
        height: number;
        driveFileId?: string;
        driveWebViewLink?: string;
        detections: Awaited<ReturnType<typeof extractFacesFromBlob>>['detections'];
      }> = [];

      let failedFiles = 0;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        setProgress({
          phase: 'scanning',
          message: `Đang quét khuôn mặt (${i + 1}/${entries.length}): ${entry.fileName}`,
          current: i + 1,
          total: entries.length,
          percent: Math.round(12 + ((i + 1) / entries.length) * 65),
        });

        try {
          const result = await extractFacesFromBlob(entry.blob);
          scanned.push({
            photoId: uid('pho'),
            fileName: entry.fileName,
            blob: entry.blob,
            mimeType: entry.mimeType,
            width: result.width,
            height: result.height,
            driveFileId: entry.driveFileId,
            driveWebViewLink: entry.driveWebViewLink,
            detections: result.detections,
          });
        } catch {
          failedFiles++;
        }
      }

      if (scanned.length === 0) {
        setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
        showError('Không đọc được ảnh hợp lệ nào trong danh sách vừa tải lên.');
        return;
      }

      setProgress({
        phase: 'clustering',
        message: 'Đang gom nhóm các khuôn mặt giống nhau...',
        current: scanned.length,
        total: scanned.length,
        percent: 82,
      });

      const { updatedFaces, assignedByPhoto } = assignDetectionsToClusters(
        albumFaces,
        activeAlbum.id,
        scanned.map((s) => ({ photoKey: s.photoId, detections: s.detections })),
        activeAlbum.threshold
      );

      let uploadedDriveCount = 0;
      let albumDriveFolderId = activeAlbum.driveFolderId;
      let albumDriveFolderUrl = activeAlbum.driveFolderUrl;

      if (driveConnected && autoUploadDrive) {
        try {
          const folder = await ensureAlbumFolder(activeAlbum.title);
          albumDriveFolderId = folder.id;
          albumDriveFolderUrl = folder.url;
          for (let i = 0; i < scanned.length; i++) {
            const item = scanned[i];
            if (item.driveFileId) continue;
            setProgress({
              phase: 'uploading',
              message: `Đang lưu ảnh gốc lên Google Drive (${i + 1}/${scanned.length})...`,
              current: i + 1,
              total: scanned.length,
              percent: Math.round(84 + ((i + 1) / scanned.length) * 14),
            });
            const uploaded = await uploadImageToDrive(item.blob, item.fileName, folder.id);
            item.driveFileId = uploaded.id;
            item.driveWebViewLink = uploaded.webViewLink;
            uploadedDriveCount++;
          }
        } catch (err) {
          setBanner({
            type: 'warning',
            text: `Đã quét xong ảnh nhưng lưu Google Drive gặp lỗi: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      }

      const newPhotos: PhotoRecord[] = [];
      const now = Date.now();
      for (const s of scanned) {
        await putPhotoBlob(s.photoId, s.blob);
        photoUrlsRef.current.set(s.photoId, URL.createObjectURL(s.blob));
        newPhotos.push({
          id: s.photoId,
          albumId: activeAlbum.id,
          fileName: s.fileName,
          mimeType: s.mimeType,
          width: s.width,
          height: s.height,
          fileSize: s.blob.size,
          ...(s.driveFileId ? { driveFileId: s.driveFileId } : {}),
          ...(s.driveWebViewLink ? { driveWebViewLink: s.driveWebViewLink } : {}),
          detections: assignedByPhoto.get(s.photoId) || [],
          manualFaceIds: [],
          addedAt: now,
        });
      }

      const updatedAlbum: AlbumRecord = {
        ...activeAlbum,
        driveFolderId: albumDriveFolderId,
        driveFolderUrl: albumDriveFolderUrl,
        updatedAt: now,
      };

      const otherFaces = faces.filter((f) => f.albumId !== activeAlbum.id);
      const nextAllFaces = [...otherFaces, ...updatedFaces];
      const nextAllPhotos = [...newPhotos, ...photos];
      const nextAlbums = albums.map((a) => (a.id === updatedAlbum.id ? updatedAlbum : a));

      await saveWorkspaceRecords({
        albums: [updatedAlbum],
        faces: updatedFaces,
        photos: newPhotos,
      });

      setAlbums(nextAlbums);
      setFaces(nextAllFaces);
      setPhotos(nextAllPhotos);
      setPhotoUrls(new Map(photoUrlsRef.current));

      if (!selectedKey && updatedFaces.length > 0) {
        setSelectedKey(updatedFaces[0].id);
      }

      setProgress({ phase: 'done', message: 'Hoàn tất!', current: entries.length, total: entries.length, percent: 100 });
      const totalNewDets = newPhotos.reduce((acc, p) => acc + p.detections.length, 0);
      showSuccess(
        `Đã quét ${newPhotos.length} ảnh, nhận diện ${totalNewDets} lượt khuôn mặt (${updatedFaces.length} nhóm khuôn mặt)${
          uploadedDriveCount > 0 ? ` và lưu ${uploadedDriveCount} ảnh lên Google Drive` : ''
        }${failedFiles > 0 ? `. Bỏ qua ${failedFiles} tệp lỗi.` : '.'}`
      );
    } catch (err) {
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    setProgress({
      phase: 'unpacking',
      message: 'Đang giải nén và kiểm tra danh sách ảnh...',
      current: 0,
      total: 1,
      percent: 4,
    });
    try {
      const { images } = await unpackUploadedFiles(files);
      if (images.length === 0) {
        setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
        showError('Không tìm thấy tệp ảnh hợp lệ (JPG, PNG, WebP) trong tệp/thư mục vừa chọn.');
        return;
      }
      await processImageEntries(images);
    } catch (err) {
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePickFromDrive = async () => {
    if (!(await ensureDriveConnected())) return;
    setBanner(null);
    try {
      const picked = await openDriveImagePicker();
      if (picked.length === 0) return;

      setProgress({
        phase: 'unpacking',
        message: `Đang tải ${picked.length} ảnh từ Google Drive để nhận diện...`,
        current: 0,
        total: picked.length,
        percent: 8,
      });

      const entries: Array<{
        fileName: string;
        blob: Blob;
        mimeType: string;
        driveFileId: string;
        driveWebViewLink: string;
      }> = [];

      for (let i = 0; i < picked.length; i++) {
        const item = picked[i];
        setProgress({
          phase: 'unpacking',
          message: `Đang tải từ Google Drive (${i + 1}/${picked.length}): ${item.name}`,
          current: i + 1,
          total: picked.length,
          percent: Math.round(((i + 1) / picked.length) * 10),
        });
        const blob = await fetchDriveFileBlob(item.id);
        entries.push({
          fileName: item.name,
          blob,
          mimeType: item.mimeType || blob.type || 'image/jpeg',
          driveFileId: item.id,
          driveWebViewLink: `https://drive.google.com/file/d/${item.id}/view`,
        });
      }

      await processImageEntries(entries);
    } catch (err) {
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateFaceMeta = async (
    faceId: string,
    patch: Partial<Pick<FaceCluster, 'name' | 'studentNote' | 'isNamed' | 'shareMessage'>>
  ) => {
    const target = faces.find((f) => f.id === faceId);
    if (!target) return;
    const updated: FaceCluster = { ...target, ...patch, updatedAt: Date.now() };
    setFaces((prev) => prev.map((f) => (f.id === faceId ? updated : f)));
    await saveWorkspaceRecords({ faces: [updated] });
  };

  const handleChooseAvatar = async (faceId: string, dataUrl: string) => {
    const target = faces.find((f) => f.id === faceId);
    if (!target) return;
    const updated: FaceCluster = { ...target, avatarDataUrl: dataUrl, updatedAt: Date.now() };
    setFaces((prev) => prev.map((f) => (f.id === faceId ? updated : f)));
    await saveWorkspaceRecords({ faces: [updated] });
  };

  const handleMergeFace = async (sourceFaceId: string, targetFaceId: string) => {
    const source = faces.find((f) => f.id === sourceFaceId);
    const target = faces.find((f) => f.id === targetFaceId);
    if (!source || !target) return;

    const totalSamples = source.sampleCount + target.sampleCount;
    const mergedDescriptor = target.descriptor.map((val, i) =>
      Number(((val * target.sampleCount + (source.descriptor[i] || 0) * source.sampleCount) / Math.max(1, totalSamples)).toFixed(4))
    );

    const updatedTarget: FaceCluster = {
      ...target,
      descriptor: mergedDescriptor,
      sampleCount: totalSamples,
      updatedAt: Date.now(),
    };

    const touchedPhotos: PhotoRecord[] = [];
    const nextPhotos = photos.map((p) => {
      const hasSource =
        p.detections.some((d) => d.faceId === sourceFaceId) ||
        p.manualFaceIds.includes(sourceFaceId);
      if (!hasSource) return p;

      const nextDets = p.detections.map((d) =>
        d.faceId === sourceFaceId ? { ...d, faceId: targetFaceId } : d
      );
      const nextManual = Array.from(
        new Set(
          p.manualFaceIds.map((id) => (id === sourceFaceId ? targetFaceId : id))
        )
      );
      const updated = { ...p, detections: nextDets, manualFaceIds: nextManual };
      touchedPhotos.push(updated);
      return updated;
    });

    await saveWorkspaceRecords({
      faces: [updatedTarget],
      photos: touchedPhotos,
      deleteFaceIds: [sourceFaceId],
    });

    setFaces((prev) =>
      prev.filter((f) => f.id !== sourceFaceId).map((f) => (f.id === targetFaceId ? updatedTarget : f))
    );
    setPhotos(nextPhotos);
    setSelectedKey(targetFaceId);
    showSuccess(`Đã gộp “${source.name}” vào “${target.name}”.`);
  };

  const handleDeleteFace = (faceId: string) => {
    const face = faces.find((f) => f.id === faceId);
    if (!face) return;
    setConfirmDialog({
      title: 'Xóa nhóm khuôn mặt',
      actionLabel: 'Xóa danh sách nhóm khuôn mặt',
      targetLabel: face.name,
      affectedCountLabel: `1 nhóm (giữ nguyên toàn bộ ảnh gốc)`,
      description: 'Nhóm này sẽ bị gỡ khỏi danh sách. Các ảnh gốc vẫn nằm trong bộ nhớ và chuyển sang mục chưa nhận diện nếu không còn khuôn mặt khác.',
      confirmText: 'Xóa nhóm',
      destructive: true,
      onConfirm: async () => {
        const touchedPhotos: PhotoRecord[] = [];
        const nextPhotos = photos.map((p) => {
          const nextDets = p.detections.filter((d) => d.faceId !== faceId);
          const nextManual = p.manualFaceIds.filter((id) => id !== faceId);
          if (
            nextDets.length === p.detections.length &&
            nextManual.length === p.manualFaceIds.length
          ) {
            return p;
          }
          const updated = { ...p, detections: nextDets, manualFaceIds: nextManual };
          touchedPhotos.push(updated);
          return updated;
        });

        await saveWorkspaceRecords({
          photos: touchedPhotos,
          deleteFaceIds: [faceId],
        });
        setFaces((prev) => prev.filter((f) => f.id !== faceId));
        setPhotos(nextPhotos);
        setSelectedKey(null);
      },
    });
  };

  const handleRemovePhotoFromFace = async (photoId: string, faceId: string) => {
    const target = photos.find((p) => p.id === photoId);
    if (!target) return;
    const updated: PhotoRecord = {
      ...target,
      detections: target.detections.filter((d) => d.faceId !== faceId),
      manualFaceIds: target.manualFaceIds.filter((id) => id !== faceId),
    };
    setPhotos((prev) => prev.map((p) => (p.id === photoId ? updated : p)));
    await saveWorkspaceRecords({ photos: [updated] });
  };

  const handleAssignPhotoToFace = async (photoId: string, targetFaceId: string) => {
    const target = photos.find((p) => p.id === photoId);
    if (!target) return;
    const updated: PhotoRecord = {
      ...target,
      manualFaceIds: Array.from(new Set([...target.manualFaceIds, targetFaceId])),
    };
    setPhotos((prev) => prev.map((p) => (p.id === photoId ? updated : p)));
    await saveWorkspaceRecords({ photos: [updated] });
    const faceName = faces.find((f) => f.id === targetFaceId)?.name || 'học sinh';
    showSuccess(`Đã gắn ảnh “${target.fileName}” vào ${faceName}.`);
  };

  const handleDeletePhoto = async (photoId: string) => {
    const oldUrl = photoUrlsRef.current.get(photoId);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      photoUrlsRef.current.delete(photoId);
      setPhotoUrls(new Map(photoUrlsRef.current));
    }
    await saveWorkspaceRecords({ deletePhotoIds: [photoId] });
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const handleThresholdChange = async (val: number) => {
    if (!activeAlbum) return;
    const updated = { ...activeAlbum, threshold: val, updatedAt: Date.now() };
    setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    await saveWorkspaceRecords({ albums: [updated] });
  };

  const handleRecluster = async () => {
    if (!activeAlbum) return;
    setIsWorking(true);
    try {
      const result = reclusterUnnamedFaces(faces, photos, activeAlbum.id, activeAlbum.threshold);
      const oldIds = new Set(faces.filter((f) => f.albumId === activeAlbum.id).map((f) => f.id));
      const newIds = new Set(result.faces.filter((f) => f.albumId === activeAlbum.id).map((f) => f.id));
      const deleteFaceIds = Array.from(oldIds).filter((id) => !newIds.has(id));

      await saveWorkspaceRecords({
        faces: result.faces.filter((f) => f.albumId === activeAlbum.id),
        photos: result.photos.filter((p) => p.albumId === activeAlbum.id),
        deleteFaceIds,
      });

      setFaces(result.faces);
      setPhotos(result.photos);
      showSuccess(
        `Đã phân cụm lại với độ nhạy ${activeAlbum.threshold.toFixed(2)}. Các học sinh đã đặt tên được giữ nguyên.`
      );
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportSingleZip = async () => {
    if (!selectedFace || displayedPhotos.length === 0) return;
    setIsWorking(true);
    setProgress({
      phase: 'uploading',
      message: `Đang đóng gói thư mục ZIP cho ${selectedFace.name}...`,
      current: 0,
      total: displayedPhotos.length,
      percent: 10,
    });
    try {
      const res = await exportSingleFaceZip({
        studentName: selectedFace.name,
        photos: displayedPhotos,
        getBlobForPhoto,
        onProgress: (cur, tot, fileName) =>
          setProgress({
            phase: 'uploading',
            message: `Đang nén (${cur}/${tot}): ${fileName}`,
            current: cur,
            total: tot,
            percent: Math.round((cur / tot) * 100),
          }),
      });
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showSuccess(`Đã tải xuống file ZIP gồm ${res.exportedCount} ảnh của ${selectedFace.name}.`);
    } catch (err) {
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportAllZip = async () => {
    if (!activeAlbum || albumFaces.length === 0) return;
    setIsWorking(true);
    setProgress({
      phase: 'uploading',
      message: 'Đang nén toàn bộ thư mục từng học sinh...',
      current: 0,
      total: albumFaces.length,
      percent: 5,
    });
    try {
      const res = await exportAllFacesZip({
        albumTitle: activeAlbum.title,
        faces: albumFaces,
        photos: albumPhotos,
        includeUnmatched: true,
        getBlobForPhoto,
        onProgress: (cur, tot, label) =>
          setProgress({
            phase: 'uploading',
            message: `Đang đóng gói (${cur}/${tot}): ${label}`,
            current: cur,
            total: tot,
            percent: Math.round((cur / tot) * 100),
          }),
      });
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showSuccess(`Đã xuất file ZIP gồm ${res.folderCount} thư mục (${res.exportedEntries} lượt ảnh).`);
    } catch (err) {
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsWorking(false);
    }
  };

  const exportFaceToDrive = async (targetFace: FaceCluster, targetPhotos: PhotoRecord[]) => {
    if (!activeAlbum) return;
    if (!(await ensureDriveConnected())) return;
    setIsWorking(true);
    setProgress({
      phase: 'uploading',
      message: `Đang tạo thư mục Google Drive cho ${targetFace.name}...`,
      current: 0,
      total: targetPhotos.length,
      percent: 5,
    });
    try {
      const res = await exportStudentFolderToDrive({
        albumTitle: activeAlbum.title,
        studentName: targetFace.name,
        photos: targetPhotos,
        getBlobForPhoto,
        onProgress: (cur, tot, fileName) =>
          setProgress({
            phase: 'uploading',
            message: `Đang xuất lên Drive (${cur}/${tot}): ${fileName}`,
            current: cur,
            total: tot,
            percent: Math.round((cur / tot) * 100),
          }),
      });

      const updatedFace: FaceCluster = {
        ...targetFace,
        driveExportFolderId: res.folderId,
        driveExportFolderUrl: res.folderUrl,
        driveExportedFileIds: res.exportedFiles.map((x) => x.fileId),
        updatedAt: Date.now(),
      };
      setFaces((prev) => prev.map((f) => (f.id === targetFace.id ? updatedFace : f)));
      await saveWorkspaceRecords({ faces: [updatedFace] });

      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showSuccess(
        `Đã xuất thư mục Google Drive cho ${targetFace.name}: tải mới ${res.uploadedCount}, sao chép ${res.copiedCount}, đã có sẵn ${res.skippedCount}.`
      );
    } catch (err) {
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportAllDrive = async () => {
    if (!activeAlbum) return;
    if (!(await ensureDriveConnected())) return;
    const eligible = albumFaces.filter((f) => (photoCountByFace.get(f.id) || 0) > 0);
    if (eligible.length === 0) return;

    setIsWorking(true);
    let done = 0;
    const updatedFacesList: FaceCluster[] = [];
    try {
      for (const f of eligible) {
        const facePhotos = albumPhotos.filter(
          (p) => p.detections.some((d) => d.faceId === f.id) || p.manualFaceIds.includes(f.id)
        );
        setProgress({
          phase: 'uploading',
          message: `Đang xuất thư mục (${done + 1}/${eligible.length}): ${f.name}`,
          current: done + 1,
          total: eligible.length,
          percent: Math.round(((done + 1) / eligible.length) * 100),
        });
        const res = await exportStudentFolderToDrive({
          albumTitle: activeAlbum.title,
          studentName: f.name,
          photos: facePhotos,
          getBlobForPhoto,
        });
        updatedFacesList.push({
          ...f,
          driveExportFolderId: res.folderId,
          driveExportFolderUrl: res.folderUrl,
          driveExportedFileIds: res.exportedFiles.map((x) => x.fileId),
          updatedAt: Date.now(),
        });
        done++;
      }

      const mapById = new Map(updatedFacesList.map((f) => [f.id, f]));
      setFaces((prev) => prev.map((f) => mapById.get(f.id) || f));
      await saveWorkspaceRecords({ faces: updatedFacesList });

      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showSuccess(`Đã xuất ${done} thư mục học sinh lên Google Drive (trong thư mục SoAnh Lop / ${activeAlbum.title}).`);
    } catch (err) {
      setProgress({ phase: 'idle', message: '', current: 0, total: 0, percent: 0 });
      showError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsWorking(false);
    }
  };

  const handleRequestEnableShare = (message: string) => {
    if (!selectedFace || !selectedFace.driveExportFolderId) return;
    const folderId = selectedFace.driveExportFolderId;
    const fileIds = selectedFace.driveExportedFileIds || [];

    setConfirmDialog({
      title: 'Xác nhận chia sẻ thư mục Google Drive',
      actionLabel: 'Cấp quyền xem bằng đường link (Anyone with link)',
      targetLabel: `Thư mục "${selectedFace.name}"`,
      affectedCountLabel: `1 thư mục + ${fileIds.length} ảnh bên trong`,
      description:
        'Sau khi xác nhận, bất kỳ phụ huynh nào nhận được đường link này đều có thể xem và tải đúng những ảnh trong thư mục của học sinh này. Bạn có thể thu hồi quyền bất cứ lúc nào.',
      confirmText: 'Xác nhận chia sẻ',
      onConfirm: async () => {
        setIsWorking(true);
        try {
          await grantAnyoneReaderPermissions([folderId, ...fileIds]);
          const updated: FaceCluster = {
            ...selectedFace,
            isDriveFolderShared: true,
            shareMessage: message,
            updatedAt: Date.now(),
          };
          setFaces((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
          await saveWorkspaceRecords({ faces: [updated] });
          showSuccess(`Đã bật chia sẻ thư mục của ${selectedFace.name}. Sao chép link để gửi phụ huynh!`);
        } catch (err) {
          showError(err instanceof Error ? err.message : String(err));
        } finally {
          setIsWorking(false);
        }
      },
    });
  };

  const handleRequestRevokeShare = () => {
    if (!selectedFace || !selectedFace.driveExportFolderId) return;
    const folderId = selectedFace.driveExportFolderId;
    const fileIds = selectedFace.driveExportedFileIds || [];

    setConfirmDialog({
      title: 'Thu hồi quyền chia sẻ Google Drive',
      actionLabel: 'Gỡ quyền truy cập qua đường link công khai',
      targetLabel: `Thư mục "${selectedFace.name}"`,
      affectedCountLabel: `1 thư mục + ${fileIds.length} ảnh bên trong`,
      description:
        'Phụ huynh sẽ không thể mở hoặc tải ảnh bằng đường link cũ nữa (ảnh gốc trên Drive của bạn vẫn an toàn).',
      confirmText: 'Thu hồi chia sẻ',
      destructive: true,
      onConfirm: async () => {
        setIsWorking(true);
        try {
          await revokeAnyoneReaderPermissions([folderId, ...fileIds]);
          const updated: FaceCluster = {
            ...selectedFace,
            isDriveFolderShared: false,
            updatedAt: Date.now(),
          };
          setFaces((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
          await saveWorkspaceRecords({ faces: [updated] });
          showSuccess(`Đã thu hồi link chia sẻ của ${selectedFace.name}.`);
        } catch (err) {
          showError(err instanceof Error ? err.message : String(err));
        } finally {
          setIsWorking(false);
        }
      },
    });
  };

  const handleDownloadSinglePhoto = async (photo: PhotoRecord) => {
    const blob = await getBlobForPhoto(photo);
    if (!blob) {
      if (photo.driveWebViewLink) {
        window.open(photo.driveWebViewLink, '_blank', 'noopener,noreferrer');
        return;
      }
      showError('Không tìm thấy tệp ảnh để tải xuống.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = photo.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleCreateAlbum = async () => {
    const title = newAlbumTitle.trim();
    if (!title) return;
    const now = Date.now();
    const album: AlbumRecord = {
      id: uid('alb'),
      title,
      className: title,
      threshold: 0.5,
      createdAt: now,
      updatedAt: now,
    };
    await saveWorkspaceRecords({ albums: [album] });
    setAlbums((prev) => [album, ...prev]);
    setActiveAlbumId(album.id);
    setSelectedKey(null);
    setNewAlbumTitle('');
    setShowNewAlbumModal(false);
  };

  const handleDeleteAlbum = () => {
    if (!activeAlbum || albums.length <= 1) return;
    const delPhotos = albumPhotos.map((p) => p.id);
    const delFaces = albumFaces.map((f) => f.id);
    setConfirmDialog({
      title: 'Xóa album khỏi trình duyệt',
      actionLabel: 'Xóa dữ liệu album trên thiết bị này',
      targetLabel: activeAlbum.title,
      affectedCountLabel: `${delPhotos.length} ảnh & ${delFaces.length} nhóm khuôn mặt`,
      description: 'Thao tác này chỉ xóa dữ liệu lưu cục bộ trên trình duyệt. Các tệp đã lưu trên Google Drive không bị xóa.',
      confirmText: 'Xóa album',
      destructive: true,
      onConfirm: async () => {
        await saveWorkspaceRecords({
          deleteAlbumId: activeAlbum.id,
          deleteFaceIds: delFaces,
          deletePhotoIds: delPhotos,
        });
        for (const pid of delPhotos) {
          const url = photoUrlsRef.current.get(pid);
          if (url) URL.revokeObjectURL(url);
          photoUrlsRef.current.delete(pid);
        }
        setPhotoUrls(new Map(photoUrlsRef.current));
        const remaining = albums.filter((a) => a.id !== activeAlbum.id);
        setAlbums(remaining);
        setFaces((prev) => prev.filter((f) => f.albumId !== activeAlbum.id));
        setPhotos((prev) => prev.filter((p) => p.albumId !== activeAlbum.id));
        setActiveAlbumId(remaining[0]?.id || '');
        setSelectedKey(null);
      },
    });
  };

  const handleExportProfiles = () => {
    if (!activeAlbum) return;
    const count = exportStudentProfilesJson(activeAlbum, faces);
    if (count > 0) {
      showSuccess(`Đã xuất hồ sơ khuôn mặt của ${count} học sinh đã đặt tên ra file JSON.`);
    }
  };

  const handleImportProfiles = async (file: File) => {
    if (!activeAlbum) return;
    try {
      const profiles = await parseStudentProfilesJson(file);
      const now = Date.now();
      const imported: FaceCluster[] = profiles.map((p) => ({
        id: uid('face'),
        albumId: activeAlbum.id,
        name: p.name,
        isNamed: true,
        studentNote: p.studentNote,
        avatarDataUrl: p.avatarDataUrl,
        descriptor: p.descriptor,
        sampleCount: p.sampleCount,
        updatedAt: now,
      }));
      await saveWorkspaceRecords({ faces: imported });
      setFaces((prev) => [...imported, ...prev]);
      showSuccess(`Đã nhập ${imported.length} hồ sơ khuôn mặt học sinh. Các ảnh tải lên sau sẽ tự nhận diện theo danh sách này!`);
    } catch (err) {
      showError(err instanceof Error ? err.message : String(err));
    }
  };

  if (!loadedDb) {
    return (
      <div className="empty-state" style={{ minHeight: '100vh', justifyContent: 'center' }}>
        <p>Đang mở SổẢnh Lớp...</p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar__brand">
          <div className="brand-mark">
            <Camera size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">SổẢnh Lớp</div>
            <div className="brand-subtitle">Nhận diện khuôn mặt &amp; chia sẻ ảnh học sinh</div>
          </div>
        </div>

        <div className="topbar__actions">
          {albums.length > 0 && (
            <div className="album-switcher">
              <select
                value={activeAlbum?.id || ''}
                onChange={(e) => {
                  setActiveAlbumId(e.target.value);
                  setSelectedKey(null);
                }}
                aria-label="Chọn album lớp"
              >
                {albums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                style={{ width: 28, height: 28 }}
                title="Tạo album mới"
                onClick={() => setShowNewAlbumModal(true)}
              >
                <FolderPlus size={15} />
              </button>
              {albums.length > 1 && (
                <button
                  type="button"
                  className="btn btn--ghost btn--icon"
                  style={{ width: 28, height: 28, color: 'var(--danger)' }}
                  title="Xóa album đang chọn"
                  onClick={handleDeleteAlbum}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          )}

          {driveConnected ? (
            <button
              type="button"
              className="status-pill status-pill--connected"
              onClick={() => setShowDriveSettings(true)}
            >
              <span className="status-dot" />
              <span>Đã nối Google Drive</span>
              <Settings2 size={13} />
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <GoogleAuthorizeButton
                label="Kết nối Google Drive"
                onClick={handleQuickConnectDrive}
              />
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                title="Cài đặt Google Drive"
                aria-label="Cài đặt Google Drive"
                onClick={() => setShowDriveSettings(true)}
              >
                <Settings2 size={17} />
              </button>
            </div>
          )}
        </div>
      </header>

      {banner && (
        <div
          className={`alert-banner ${
            banner.type === 'warning'
              ? 'alert-banner--warning'
              : banner.type === 'success'
                ? 'alert-banner--success'
                : ''
          }`}
          role={banner.type === 'error' ? 'alert' : 'status'}
        >
          <div className="alert-banner__content">
            {banner.type === 'success' ? (
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            ) : (
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            style={{ width: 28, height: 28 }}
            onClick={() => setBanner(null)}
            aria-label="Đóng thông báo"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <main className="workspace-main">
        <UploadScanPanel
          compact={albumPhotos.length > 0}
          photoCount={albumPhotos.length}
          faceCount={albumFaces.length}
          driveConnected={driveConnected}
          autoUploadDrive={autoUploadDrive}
          onToggleAutoUploadDrive={setAutoUploadDrive}
          progress={progress}
          isBusy={isBusy}
          faces={albumFaces}
          onFilesSelected={handleFilesSelected}
          onPickFromDrive={handlePickFromDrive}
          onSelectFace={(fid) => {
            setSelectedKey(fid);
            setMobilePane('photos');
          }}
          onError={showError}
        />

        {albumPhotos.length === 0 && albumFaces.length === 0 ? (
          <section className="guide-grid" aria-label="Quy trình 3 bước">
            <div className="guide-card">
              <span className="guide-card__step">1</span>
              <h3>Tải ảnh lên (hoặc file .zip Google Photos)</h3>
              <p>
                Thả cả thư mục ảnh sự kiện, ảnh rời, chọn từ Google Drive hoặc tải thẳng file <code>.zip</code> từ album Google Photos.
              </p>
            </div>
            <div className="guide-card">
              <span className="guide-card__step">2</span>
              <h3>AI tự gom từng khuôn mặt học sinh</h3>
              <p>
                Mô hình chạy ngay trên trình duyệt, không gửi ảnh ra máy chủ lạ. Bạn chỉ cần đặt tên hoặc gộp các góc chụp khác nhau 1 lần.
              </p>
            </div>
            <div className="guide-card">
              <span className="guide-card__step">3</span>
              <h3>Xuất thư mục &amp; chia sẻ riêng cho phụ huynh</h3>
              <p>
                Tải file <code>.zip</code> đã chia thư mục theo từng em, hoặc xuất thẳng lên Google Drive kèm link gửi Zalo riêng từng phụ huynh.
              </p>
            </div>
          </section>
        ) : (
          <>
            <div className="mobile-tabs">
              <button
                type="button"
                className={`btn btn--sm ${mobilePane === 'faces' ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => setMobilePane('faces')}
              >
                Khuôn mặt ({albumFaces.length})
              </button>
              <button
                type="button"
                className={`btn btn--sm ${mobilePane === 'photos' ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => setMobilePane('photos')}
              >
                Ảnh ({displayedPhotos.length})
              </button>
            </div>

            <div className="workspace-grid">
              <div className={mobilePane === 'photos' ? 'mobile-hidden' : ''}>
                <FaceSidebar
                  faces={albumFaces}
                  photoCountByFace={photoCountByFace}
                  unmatchedCount={unmatchedPhotos.length}
                  selectedKey={selectedKey}
                  searchQuery={searchQuery}
                  filterMode={filterMode}
                  threshold={activeAlbum?.threshold ?? 0.5}
                  isBusy={isBusy}
                  onSelectFace={(fid) => {
                    setSelectedKey(fid);
                    setMobilePane('photos');
                  }}
                  onSelectUnmatched={() => {
                    setSelectedKey('__unmatched__');
                    setMobilePane('photos');
                  }}
                  onSearchChange={setSearchQuery}
                  onFilterChange={setFilterMode}
                  onThresholdChange={handleThresholdChange}
                  onRecluster={handleRecluster}
                  onExportAllZip={handleExportAllZip}
                  onExportAllDrive={handleExportAllDrive}
                  onExportProfiles={handleExportProfiles}
                  onImportProfiles={handleImportProfiles}
                />
              </div>

              <div className={mobilePane === 'faces' ? 'mobile-hidden' : ''}>
                <FaceDetailView
                  face={selectedFace}
                  isUnmatchedView={isUnmatchedView}
                  photos={displayedPhotos}
                  allFaces={albumFaces}
                  photoUrls={photoUrls}
                  showBoxes={showBoxes}
                  isBusy={isBusy}
                  onToggleShowBoxes={setShowBoxes}
                  onUpdateFaceMeta={handleUpdateFaceMeta}
                  onChooseAvatar={handleChooseAvatar}
                  onMergeFace={handleMergeFace}
                  onDeleteFace={handleDeleteFace}
                  onRemovePhotoFromFace={handleRemovePhotoFromFace}
                  onAssignPhotoToFace={handleAssignPhotoToFace}
                  onDeletePhoto={handleDeletePhoto}
                  onExportFaceZip={handleExportSingleZip}
                  onExportFaceDrive={() =>
                    selectedFace && exportFaceToDrive(selectedFace, displayedPhotos)
                  }
                  onOpenShareModal={() => setShowShareModal(true)}
                  onDownloadSinglePhoto={handleDownloadSinglePhoto}
                />
              </div>
            </div>
          </>
        )}
      </main>

      <DriveSettingsModal
        open={showDriveSettings}
        connected={driveConnected}
        onClose={() => setShowDriveSettings(false)}
        onStatusChange={(connected, msg) => {
          setDriveConnected(connected);
          if (msg) showSuccess(msg);
        }}
        onError={showError}
      />

      {activeAlbum && (
        <ShareModal
          open={showShareModal}
          album={activeAlbum}
          face={selectedFace}
          photos={displayedPhotos}
          driveConnected={driveConnected}
          isBusy={isBusy}
          onClose={() => setShowShareModal(false)}
          onQuickConnectDrive={handleQuickConnectDrive}
          onOpenDriveSettings={() => setShowDriveSettings(true)}
          onExportToDrive={async () => {
            if (selectedFace) await exportFaceToDrive(selectedFace, displayedPhotos);
          }}
          onRequestEnableShare={handleRequestEnableShare}
          onRequestRevokeShare={handleRequestRevokeShare}
          onUpdateShareMessage={(msg) => {
            if (selectedFace) handleUpdateFaceMeta(selectedFace.id, { shareMessage: msg });
          }}
        />
      )}

      {showNewAlbumModal && (
        <div className="modal-backdrop" onClick={() => setShowNewAlbumModal(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-album-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal__header">
              <h2 id="new-album-title">Tạo album sự kiện mới</h2>
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                onClick={() => setShowNewAlbumModal(false)}
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal__body">
              <div className="field">
                <label htmlFor="new-album-input">Tên album / sự kiện</label>
                <input
                  id="new-album-input"
                  type="text"
                  placeholder="Ví dụ: Dã ngoại 20/11 - Lớp 5A"
                  value={newAlbumTitle}
                  onChange={(e) => setNewAlbumTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateAlbum();
                  }}
                />
              </div>
            </div>
            <div className="modal__footer">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setShowNewAlbumModal(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={!newAlbumTitle.trim()}
                onClick={handleCreateAlbum}
              >
                Tạo album
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
}

export default function App() {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (hash.startsWith('#/xem/')) {
    return <ParentGalleryPage payload={decodeParentShareHash(hash)} />;
  }

  return <TeacherWorkspace />;
}
