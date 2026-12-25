import JSZip from 'jszip';
import type { FaceCluster, PhotoRecord } from '../types';

export function sanitizeFolderName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  return cleaned || 'Hoc_Sinh';
}

function makeUniqueFileName(used: Set<string>, fileName: string): string {
  if (!used.has(fileName)) {
    used.add(fileName);
    return fileName;
  }
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : '';
  let idx = 2;
  while (used.has(`${stem}_${idx}${ext}`)) idx++;
  const candidate = `${stem}_${idx}${ext}`;
  used.add(candidate);
  return candidate;
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function exportSingleFaceZip(params: {
  studentName: string;
  photos: PhotoRecord[];
  getBlobForPhoto: (photo: PhotoRecord) => Promise<Blob | null>;
  onProgress?: (current: number, total: number, fileName: string) => void;
}): Promise<{ exportedCount: number; missingCount: number }> {
  const { studentName, photos, getBlobForPhoto, onProgress } = params;
  const zip = new JSZip();
  const folderName = sanitizeFolderName(studentName);
  const folder = zip.folder(folderName);
  if (!folder) throw new Error('Không thể tạo thư mục trong file ZIP.');

  const usedNames = new Set<string>();
  let exportedCount = 0;
  let missingCount = 0;

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    onProgress?.(i + 1, photos.length, photo.fileName);
    const blob = await getBlobForPhoto(photo);
    if (!blob) {
      missingCount++;
      continue;
    }
    const safeName = makeUniqueFileName(usedNames, photo.fileName);
    folder.file(safeName, blob);
    exportedCount++;
  }

  if (exportedCount === 0) {
    throw new Error('Không tìm thấy dữ liệu ảnh để xuất file ZIP.');
  }

  const outBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(outBlob, `${folderName}.zip`);
  return { exportedCount, missingCount };
}

export async function exportAllFacesZip(params: {
  albumTitle: string;
  faces: FaceCluster[];
  photos: PhotoRecord[];
  includeUnmatched?: boolean;
  getBlobForPhoto: (photo: PhotoRecord) => Promise<Blob | null>;
  onProgress?: (current: number, total: number, label: string) => void;
}): Promise<{ folderCount: number; exportedEntries: number }> {
  const { albumTitle, faces, photos, includeUnmatched = true, getBlobForPhoto, onProgress } = params;
  const zip = new JSZip();
  const rootName = sanitizeFolderName(albumTitle);
  const root = zip.folder(rootName);
  if (!root) throw new Error('Không thể tạo thư mục gốc trong file ZIP.');

  const blobCache = new Map<string, Blob | null>();
  const getCachedBlob = async (photo: PhotoRecord): Promise<Blob | null> => {
    if (blobCache.has(photo.id)) return blobCache.get(photo.id) || null;
    const blob = await getBlobForPhoto(photo);
    blobCache.set(photo.id, blob);
    return blob;
  };

  const usedFolderNames = new Set<string>();
  let folderCount = 0;
  let exportedEntries = 0;
  const unmatched = photos.filter(
    (p) => p.detections.length === 0 && p.manualFaceIds.length === 0
  );
  const totalSteps = faces.length + (includeUnmatched && unmatched.length > 0 ? 1 : 0);

  for (let i = 0; i < faces.length; i++) {
    const face = faces[i];
    const facePhotos = photos.filter(
      (p) =>
        p.detections.some((d) => d.faceId === face.id) || p.manualFaceIds.includes(face.id)
    );
    if (facePhotos.length === 0) continue;

    onProgress?.(i + 1, Math.max(1, totalSteps), face.name);
    let folderName = sanitizeFolderName(face.name);
    if (usedFolderNames.has(folderName)) {
      let n = 2;
      while (usedFolderNames.has(`${folderName}_${n}`)) n++;
      folderName = `${folderName}_${n}`;
    }
    usedFolderNames.add(folderName);

    const sub = root.folder(folderName);
    if (!sub) continue;

    const usedNames = new Set<string>();
    let addedHere = 0;
    for (const photo of facePhotos) {
      const blob = await getCachedBlob(photo);
      if (!blob) continue;
      sub.file(makeUniqueFileName(usedNames, photo.fileName), blob);
      addedHere++;
      exportedEntries++;
    }
    if (addedHere > 0) folderCount++;
  }

  if (includeUnmatched && unmatched.length > 0) {
    onProgress?.(totalSteps, Math.max(1, totalSteps), 'Chưa nhận diện khuôn mặt');
    const sub = root.folder('Chua_Nhan_Dien');
    if (sub) {
      const usedNames = new Set<string>();
      let addedHere = 0;
      for (const photo of unmatched) {
        const blob = await getCachedBlob(photo);
        if (!blob) continue;
        sub.file(makeUniqueFileName(usedNames, photo.fileName), blob);
        addedHere++;
        exportedEntries++;
      }
      if (addedHere > 0) folderCount++;
    }
  }

  if (exportedEntries === 0) {
    throw new Error('Không có dữ liệu ảnh khả dụng để xuất ZIP.');
  }

  const outBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(outBlob, `${rootName}_tat-ca-hoc-sinh.zip`);
  return { folderCount, exportedEntries };
}
