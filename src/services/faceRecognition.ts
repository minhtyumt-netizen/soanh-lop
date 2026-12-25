import * as faceapi from '@vladmandic/face-api';
import JSZip from 'jszip';
import type { FaceBox, FaceCluster, FaceDetectionRecord, PhotoRecord } from '../types';

let modelsLoaded = false;
let modelsLoadingPromise: Promise<void> | null = null;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function getModelsBaseUrl(): string {
  const cleanBase = window.location.href.split('#')[0].split('?')[0];
  const dirUrl = cleanBase.endsWith('/') ? cleanBase : cleanBase.replace(/[^/]*$/, '');
  return `${dirUrl}models`;
}

export async function loadFaceModels(onStatus?: (message: string) => void): Promise<void> {
  if (modelsLoaded) return;
  if (modelsLoadingPromise) return modelsLoadingPromise;

  modelsLoadingPromise = (async () => {
    const modelUrl = getModelsBaseUrl();
    onStatus?.('Đang tải mô hình nhận diện khuôn mặt (1/3)...');
    await faceapi.nets.ssdMobilenetv1.loadFromUri(modelUrl);
    onStatus?.('Đang tải mô hình điểm mốc khuôn mặt (2/3)...');
    await faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl);
    onStatus?.('Đang tải mô hình đặc trưng khuôn mặt (3/3)...');
    await faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl);
    modelsLoaded = true;
  })().catch((err) => {
    modelsLoadingPromise = null;
    throw new Error(
      `Không thể tải mô hình AI nhận diện khuôn mặt: ${err instanceof Error ? err.message : String(err)}`
    );
  });

  return modelsLoadingPromise;
}

export function isModelsLoaded(): boolean {
  return modelsLoaded;
}

function loadImageElement(blob: Blob): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể đọc định dạng ảnh này.'));
    };
    img.src = objectUrl;
  });
}

function cropFaceAvatar(
  sourceCanvas: HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number }
): string {
  const padding = Math.max(box.width, box.height) * 0.35;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const size = Math.max(box.width, box.height) + padding * 2;

  const sx = Math.max(0, cx - size / 2);
  const sy = Math.max(0, cy - size / 2);
  const sw = Math.min(sourceCanvas.width - sx, size);
  const sh = Math.min(sourceCanvas.height - sy, size);

  const avatar = document.createElement('canvas');
  avatar.width = 144;
  avatar.height = 144;
  const ctx = avatar.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F3EFE9';
    ctx.fillRect(0, 0, 144, 144);
    ctx.drawImage(sourceCanvas, sx, sy, Math.max(1, sw), Math.max(1, sh), 0, 0, 144, 144);
  }
  return avatar.toDataURL('image/jpeg', 0.82);
}

export interface RawDetection {
  id: string;
  box: FaceBox;
  score: number;
  descriptor: number[];
  avatarDataUrl: string;
}

export async function extractFacesFromBlob(blob: Blob): Promise<{
  width: number;
  height: number;
  detections: RawDetection[];
}> {
  await loadFaceModels();
  const { img, objectUrl } = await loadImageElement(blob);

  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const canvasW = Math.max(1, Math.round(natW * scale));
    const canvasH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas.');
    }
    ctx.drawImage(img, 0, 0, canvasW, canvasH);

    const results = await faceapi
      .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    const detections: RawDetection[] = results.map((res) => {
      const b = res.detection.box;
      const box: FaceBox = {
        x: Math.max(0, Math.min(1, b.x / canvasW)),
        y: Math.max(0, Math.min(1, b.y / canvasH)),
        width: Math.max(0, Math.min(1, b.width / canvasW)),
        height: Math.max(0, Math.min(1, b.height / canvasH)),
      };
      const descriptor = Array.from(res.descriptor, (n) => Number(n.toFixed(4)));
      return {
        id: uid('det'),
        box,
        score: Number(res.detection.score.toFixed(3)),
        descriptor,
        avatarDataUrl: cropFaceAvatar(canvas, b),
      };
    });

    return { width: natW, height: natH, detections };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function similarityPercent(distance: number): number {
  return Math.max(0, Math.min(100, Math.round((1 - distance / 1.1) * 100)));
}

function updateCentroid(centroid: number[], count: number, nextDesc: number[]): number[] {
  const out = new Array<number>(centroid.length);
  const nextCount = count + 1;
  for (let i = 0; i < centroid.length; i++) {
    out[i] = Number((((centroid[i] || 0) * count + (nextDesc[i] || 0)) / nextCount).toFixed(4));
  }
  return out;
}

export function assignDetectionsToClusters(
  existingFaces: FaceCluster[],
  albumId: string,
  batch: Array<{ photoKey: string; detections: RawDetection[] }>,
  threshold: number
): {
  updatedFaces: FaceCluster[];
  assignedByPhoto: Map<string, FaceDetectionRecord[]>;
} {
  const faces = existingFaces.map((f) => ({ ...f, descriptor: [...f.descriptor] }));
  const assignedByPhoto = new Map<string, FaceDetectionRecord[]>();
  let nextUnnamedIndex = faces.length + 1;

  for (const item of batch) {
    const usedFaceIdsInPhoto = new Set<string>();
    const assigned: FaceDetectionRecord[] = [];

    // Sort detections largest first for cleaner cluster seeds
    const sortedDetections = [...item.detections].sort(
      (a, b) => b.box.width * b.box.height - a.box.width * a.box.height
    );

    for (const det of sortedDetections) {
      let bestFace: FaceCluster | null = null;
      let bestDist = Infinity;

      for (const face of faces) {
        if (usedFaceIdsInPhoto.has(face.id)) continue;
        const dist = euclideanDistance(det.descriptor, face.descriptor);
        // Slightly prioritize already-named students on ties
        const adjusted = face.isNamed ? dist - 0.008 : dist;
        if (dist <= threshold && adjusted < bestDist) {
          bestDist = adjusted;
          bestFace = face;
        }
      }

      if (bestFace) {
        usedFaceIdsInPhoto.add(bestFace.id);
        bestFace.descriptor = updateCentroid(bestFace.descriptor, bestFace.sampleCount, det.descriptor);
        bestFace.sampleCount += 1;
        bestFace.updatedAt = Date.now();
        assigned.push({
          id: det.id,
          faceId: bestFace.id,
          box: det.box,
          score: det.score,
          descriptor: det.descriptor,
          avatarDataUrl: det.avatarDataUrl,
        });
      } else {
        const newFace: FaceCluster = {
          id: uid('face'),
          albumId,
          name: `Khuôn mặt #${nextUnnamedIndex++}`,
          isNamed: false,
          studentNote: '',
          avatarDataUrl: det.avatarDataUrl,
          descriptor: [...det.descriptor],
          sampleCount: 1,
          updatedAt: Date.now(),
        };
        faces.push(newFace);
        usedFaceIdsInPhoto.add(newFace.id);
        assigned.push({
          id: det.id,
          faceId: newFace.id,
          box: det.box,
          score: det.score,
          descriptor: det.descriptor,
          avatarDataUrl: det.avatarDataUrl,
        });
      }
    }

    assignedByPhoto.set(item.photoKey, assigned);
  }

  return { updatedFaces: faces, assignedByPhoto };
}

export function reclusterUnnamedFaces(
  currentFaces: FaceCluster[],
  photos: PhotoRecord[],
  albumId: string,
  threshold: number
): { faces: FaceCluster[]; photos: PhotoRecord[] } {
  const namedFaces = currentFaces
    .filter((f) => f.albumId === albumId && f.isNamed)
    .map((f) => ({ ...f, descriptor: [...f.descriptor] }));
  const namedIds = new Set(namedFaces.map((f) => f.id));

  const albumPhotos = photos.filter((p) => p.albumId === albumId);
  const newFaces = [...namedFaces];
  let nextIdx = 1;

  const findNextUnnamedName = (): string => {
    const used = new Set(newFaces.map((f) => f.name));
    while (used.has(`Khuôn mặt #${nextIdx}`)) nextIdx++;
    return `Khuôn mặt #${nextIdx++}`;
  };

  const updatedPhotos = photos.map((photo) => {
    if (photo.albumId !== albumId) return photo;

    const usedFaceIds = new Set<string>();
    const keptNamed = photo.detections.filter((d) => namedIds.has(d.faceId));
    keptNamed.forEach((d) => usedFaceIds.add(d.faceId));

    const updatedDetections: FaceDetectionRecord[] = [...keptNamed];
    const unnamedDets = photo.detections.filter((d) => !namedIds.has(d.faceId));

    for (const det of unnamedDets) {
      let bestFace: FaceCluster | null = null;
      let bestDist = Infinity;

      for (const face of newFaces) {
        if (usedFaceIds.has(face.id)) continue;
        const dist = euclideanDistance(det.descriptor, face.descriptor);
        if (dist <= threshold && dist < bestDist) {
          bestDist = dist;
          bestFace = face;
        }
      }

      if (bestFace) {
        usedFaceIds.add(bestFace.id);
        if (!bestFace.isNamed) {
          bestFace.descriptor = updateCentroid(bestFace.descriptor, bestFace.sampleCount, det.descriptor);
          bestFace.sampleCount += 1;
        }
        bestFace.updatedAt = Date.now();
        updatedDetections.push({ ...det, faceId: bestFace.id });
      } else {
        const newFace: FaceCluster = {
          id: uid('face'),
          albumId,
          name: findNextUnnamedName(),
          isNamed: false,
          studentNote: '',
          avatarDataUrl: det.avatarDataUrl,
          descriptor: [...det.descriptor],
          sampleCount: 1,
          updatedAt: Date.now(),
        };
        newFaces.push(newFace);
        usedFaceIds.add(newFace.id);
        updatedDetections.push({ ...det, faceId: newFace.id });
      }
    }

    return {
      ...photo,
      detections: updatedDetections,
      manualFaceIds: photo.manualFaceIds.filter((id) => newFaces.some((f) => f.id === id)),
    };
  });

  // Also recompute clean count only from albumPhotos
  void albumPhotos;

  const otherFaces = currentFaces.filter((f) => f.albumId !== albumId);
  return {
    faces: [...otherFaces, ...newFaces],
    photos: updatedPhotos,
  };
}

export async function matchPortraitToFaces(
  blob: Blob,
  faces: FaceCluster[]
): Promise<{
  avatarDataUrl: string;
  matches: Array<{ face: FaceCluster; distance: number; similarity: number }>;
}> {
  const result = await extractFacesFromBlob(blob);
  if (result.detections.length === 0) {
    throw new Error('Không tìm thấy khuôn mặt rõ ràng trong ảnh chân dung này. Vui lòng thử ảnh khác.');
  }

  // Pick largest detected face in portrait
  const primary = [...result.detections].sort(
    (a, b) => b.box.width * b.box.height - a.box.width * a.box.height
  )[0];

  const matches = faces
    .map((face) => {
      const distance = euclideanDistance(primary.descriptor, face.descriptor);
      return {
        face,
        distance,
        similarity: similarityPercent(distance),
      };
    })
    .sort((a, b) => a.distance - b.distance);

  return { avatarDataUrl: primary.avatarDataUrl, matches };
}

export interface UnpackedImageFile {
  fileName: string;
  blob: Blob;
  mimeType: string;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|bmp|gif)$/i;

function guessMimeType(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

function baseName(path: string): string {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || path;
}

export async function unpackUploadedFiles(files: File[] | FileList): Promise<{
  images: UnpackedImageFile[];
  skippedCount: number;
}> {
  const list = Array.from(files);
  const images: UnpackedImageFile[] = [];
  let skippedCount = 0;

  for (const file of list) {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.zip') || file.type === 'application/zip') {
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files);
      for (const entry of entries) {
        if (entry.dir) continue;
        const normalized = entry.name.replace(/\\/g, '/');
        const name = baseName(normalized);
        if (
          normalized.includes('__MACOSX/') ||
          name.startsWith('.') ||
          !IMAGE_EXT_REGEX.test(name)
        ) {
          skippedCount++;
          continue;
        }
        const blobData = await entry.async('blob');
        const mimeType = guessMimeType(name);
        const typedBlob = blobData.type ? blobData : new Blob([blobData], { type: mimeType });
        images.push({ fileName: name, blob: typedBlob, mimeType });
      }
    } else if (
      (file.type && file.type.startsWith('image/')) ||
      IMAGE_EXT_REGEX.test(file.name)
    ) {
      if (file.name.startsWith('.')) {
        skippedCount++;
        continue;
      }
      const mimeType = file.type || guessMimeType(file.name);
      images.push({ fileName: baseName(file.name), blob: file, mimeType });
    } else {
      skippedCount++;
    }
  }

  return { images, skippedCount };
}
