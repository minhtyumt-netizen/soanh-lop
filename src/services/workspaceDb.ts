import type {
  AlbumRecord,
  FaceCluster,
  PhotoRecord,
  StudentProfileExport,
  WorkspaceSnapshot,
} from '../types';

const DB_NAME = 'soanh_lop_workspace_v1';
const DB_VERSION = 1;
const STORE_ALBUMS = 'albums';
const STORE_FACES = 'faces';
const STORE_PHOTOS = 'photos';
const STORE_BLOBS = 'blobs';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ALBUMS)) {
        db.createObjectStore(STORE_ALBUMS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FACES)) {
        db.createObjectStore(STORE_FACES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Không thể mở bộ nhớ trình duyệt.'));
  });
}

function getAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function loadWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  const db = await openDb();
  try {
    const [albums, faces, photos] = await Promise.all([
      getAll<AlbumRecord>(db, STORE_ALBUMS),
      getAll<FaceCluster>(db, STORE_FACES),
      getAll<PhotoRecord>(db, STORE_PHOTOS),
    ]);
    return {
      albums: albums.sort((a, b) => b.updatedAt - a.updatedAt),
      faces,
      photos: photos.sort((a, b) => b.addedAt - a.addedAt),
    };
  } finally {
    db.close();
  }
}

export async function saveWorkspaceRecords(params: {
  albums?: AlbumRecord[];
  faces?: FaceCluster[];
  photos?: PhotoRecord[];
  deleteFaceIds?: string[];
  deletePhotoIds?: string[];
  deleteAlbumId?: string;
}): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const storeNames = [STORE_ALBUMS, STORE_FACES, STORE_PHOTOS, STORE_BLOBS];
      const tx = db.transaction(storeNames, 'readwrite');
      const albumsStore = tx.objectStore(STORE_ALBUMS);
      const facesStore = tx.objectStore(STORE_FACES);
      const photosStore = tx.objectStore(STORE_PHOTOS);
      const blobsStore = tx.objectStore(STORE_BLOBS);

      for (const a of params.albums || []) albumsStore.put(a);
      for (const f of params.faces || []) facesStore.put(f);
      for (const p of params.photos || []) photosStore.put(p);
      for (const id of params.deleteFaceIds || []) facesStore.delete(id);
      for (const id of params.deletePhotoIds || []) {
        photosStore.delete(id);
        blobsStore.delete(id);
      }
      if (params.deleteAlbumId) albumsStore.delete(params.deleteAlbumId);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Không thể lưu dữ liệu vào trình duyệt.'));
    });
  } finally {
    db.close();
  }
}

export async function putPhotoBlob(photoId: string, blob: Blob): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).put(blob, photoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function getPhotoBlob(photoId: string): Promise<Blob | null> {
  const db = await openDb();
  try {
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(photoId);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export function exportStudentProfilesJson(
  album: AlbumRecord,
  faces: FaceCluster[]
): number {
  const named = faces.filter((f) => f.albumId === album.id && f.isNamed);
  const payload: StudentProfileExport = {
    version: 1,
    exportedAt: Date.now(),
    albumTitle: album.title,
    className: album.className,
    profiles: named.map((f) => ({
      name: f.name,
      studentNote: f.studentNote,
      avatarDataUrl: f.avatarDataUrl,
      descriptor: f.descriptor,
      sampleCount: f.sampleCount,
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `danh-sach-khuon-mat_${album.title.replace(/[/\\:*?"<>|]/g, '_')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  return named.length;
}

export async function parseStudentProfilesJson(file: File): Promise<StudentProfileExport['profiles']> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<StudentProfileExport>;
  if (!parsed || !Array.isArray(parsed.profiles)) {
    throw new Error('File JSON không đúng định dạng danh sách khuôn mặt học sinh.');
  }
  const valid = parsed.profiles.filter(
    (p) =>
      p &&
      typeof p.name === 'string' &&
      p.name.trim().length > 0 &&
      Array.isArray(p.descriptor) &&
      p.descriptor.length === 128 &&
      p.descriptor.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
  if (valid.length === 0) {
    throw new Error('Không tìm thấy hồ sơ khuôn mặt hợp lệ trong file này.');
  }
  return valid.map((p) => ({
    name: p.name.trim().slice(0, 80),
    studentNote: typeof p.studentNote === 'string' ? p.studentNote.slice(0, 200) : '',
    avatarDataUrl:
      typeof p.avatarDataUrl === 'string' && p.avatarDataUrl.startsWith('data:image/')
        ? p.avatarDataUrl
        : '',
    descriptor: p.descriptor,
    sampleCount: typeof p.sampleCount === 'number' && p.sampleCount > 0 ? p.sampleCount : 1,
  }));
}
