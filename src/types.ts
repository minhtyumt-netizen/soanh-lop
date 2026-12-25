export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FaceDetectionRecord {
  id: string;
  faceId: string;
  box: FaceBox;
  score: number;
  descriptor: number[];
  avatarDataUrl: string;
}

export interface PhotoRecord {
  id: string;
  albumId: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  fileSize: number;
  driveFileId?: string;
  driveWebViewLink?: string;
  isSharedOnDrive?: boolean;
  detections: FaceDetectionRecord[];
  manualFaceIds: string[];
  addedAt: number;
}

export interface FaceCluster {
  id: string;
  albumId: string;
  name: string;
  isNamed: boolean;
  studentNote: string;
  avatarDataUrl: string;
  descriptor: number[];
  sampleCount: number;
  driveExportFolderId?: string;
  driveExportFolderUrl?: string;
  driveExportedFileIds?: string[];
  isDriveFolderShared?: boolean;
  shareMessage?: string;
  updatedAt: number;
}

export interface AlbumRecord {
  id: string;
  title: string;
  className: string;
  driveFolderId?: string;
  driveFolderUrl?: string;
  threshold: number;
  createdAt: number;
  updatedAt: number;
}

export interface ParentSharePayload {
  /** Student name */
  s: string;
  /** Album title */
  a: string;
  /** Optional Drive folder ID */
  f?: string;
  /** Optional teacher message */
  m?: string;
  /** Array of [driveFileId, fileName] */
  p: Array<[string, string]>;
}

export interface StudentProfileExport {
  version: 1;
  exportedAt: number;
  albumTitle: string;
  className: string;
  profiles: Array<{
    name: string;
    studentNote: string;
    avatarDataUrl: string;
    descriptor: number[];
    sampleCount: number;
  }>;
}

export interface WorkspaceSnapshot {
  albums: AlbumRecord[];
  faces: FaceCluster[];
  photos: PhotoRecord[];
}

export interface ScanProgress {
  phase: 'idle' | 'unpacking' | 'loading-model' | 'scanning' | 'clustering' | 'uploading' | 'done';
  message: string;
  current: number;
  total: number;
  percent: number;
}

export type FaceFilterMode = 'all' | 'named' | 'unnamed' | 'no-face';

export interface ConfirmDialogState {
  title: string;
  actionLabel: string;
  targetLabel: string;
  affectedCountLabel: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}
