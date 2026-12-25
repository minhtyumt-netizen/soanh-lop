import {
  clearAccessToken,
  fetchWorkspaceApi,
  getAccessToken,
  getConfiguredClientId,
  getConfiguredPickerKey,
} from './googleAuth';
import type { PhotoRecord } from '../types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,mimeType';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const APP_ROOT_FOLDER_NAME = 'SoAnh Lop';

interface DriveFileItem {
  id: string;
  name: string;
  mimeType?: string;
  webViewLink?: string;
}

interface DriveListResponse {
  files?: DriveFileItem[];
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function findOrCreateFolder(
  folderName: string,
  parentId?: string
): Promise<{ id: string; url: string }> {
  const safeName = folderName.trim() || 'Thu muc anh';
  const parentClause = parentId
    ? ` and '${escapeDriveQuery(parentId)}' in parents`
    : ` and 'root' in parents`;
  const q = `mimeType = '${FOLDER_MIME}' and name = '${escapeDriveQuery(safeName)}' and trashed = false${parentClause}`;

  const existing = await fetchWorkspaceApi<DriveListResponse>(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=5`
  );

  if (existing.files && existing.files.length > 0) {
    const id = existing.files[0].id;
    return { id, url: `https://drive.google.com/drive/folders/${id}` };
  }

  const created = await fetchWorkspaceApi<DriveFileItem>(`${DRIVE_API}/files?fields=id,name,webViewLink`, {
    method: 'POST',
    body: JSON.stringify({
      name: safeName,
      mimeType: FOLDER_MIME,
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });

  return {
    id: created.id,
    url: `https://drive.google.com/drive/folders/${created.id}`,
  };
}

export async function ensureAppRootFolder(): Promise<{ id: string; url: string }> {
  return findOrCreateFolder(APP_ROOT_FOLDER_NAME);
}

export async function ensureAlbumFolder(albumTitle: string): Promise<{ id: string; url: string }> {
  const root = await ensureAppRootFolder();
  return findOrCreateFolder(albumTitle, root.id);
}

export async function listChildFileNames(folderId: string): Promise<Set<string>> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and trashed = false`;
  const names = new Set<string>();
  let pageToken = '';

  do {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetchWorkspaceApi<{ files?: DriveFileItem[]; nextPageToken?: string }>(
      `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=nextPageToken,files(name)&pageSize=100${tokenParam}`
    );
    for (const file of res.files || []) {
      names.add(file.name);
    }
    pageToken = res.nextPageToken || '';
  } while (pageToken);

  return names;
}

export async function uploadImageToDrive(
  blob: Blob,
  fileName: string,
  folderId: string
): Promise<{ id: string; name: string; webViewLink: string; mimeType: string }> {
  const token = await getAccessToken({ interactive: true });
  const mimeType = blob.type || 'image/jpeg';
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType,
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', blob, fileName);

  const res = await fetch(DRIVE_UPLOAD_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: form,
  });

  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Phiên kết nối Google Drive đã hết hạn. Vui lòng kết nối lại.');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Không thể tải ảnh "${fileName}" lên Google Drive (${res.status}): ${text || res.statusText}`);
  }

  const data = (await res.json()) as DriveFileItem;
  return {
    id: data.id,
    name: data.name || fileName,
    mimeType: data.mimeType || mimeType,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function copyDriveFileToFolder(
  sourceFileId: string,
  fileName: string,
  destinationFolderId: string
): Promise<{ id: string; name: string; webViewLink: string }> {
  const data = await fetchWorkspaceApi<DriveFileItem>(
    `${DRIVE_API}/files/${encodeURIComponent(sourceFileId)}/copy?fields=id,name,webViewLink`,
    {
      method: 'POST',
      body: JSON.stringify({
        name: fileName,
        parents: [destinationFolderId],
      }),
    }
  );
  return {
    id: data.id,
    name: data.name || fileName,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function fetchDriveFileBlob(fileId: string): Promise<Blob> {
  const token = await getAccessToken({ interactive: true });
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Phiên kết nối Google Drive đã hết hạn. Vui lòng kết nối lại.');
  }
  if (!res.ok) {
    throw new Error(`Không thể tải ảnh từ Google Drive (${res.status}).`);
  }
  return res.blob();
}

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
}

function waitForGapi(): Promise<any> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (window.gapi) {
        window.gapi.load('picker', {
          callback: () => resolve(window.gapi),
          onerror: () => reject(new Error('Không thể tải Google Picker.')),
        });
        return;
      }
      if (Date.now() - start > 10_000) {
        reject(new Error('Thư viện Google Picker chưa sẵn sàng. Vui lòng kiểm tra kết nối mạng.'));
        return;
      }
      window.setTimeout(check, 200);
    };
    check();
  });
}

export async function openDriveImagePicker(): Promise<PickedDriveFile[]> {
  const accessToken = await getAccessToken({ interactive: true });
  await waitForGapi();

  const pickerNs = window.google?.picker;
  if (!pickerNs) {
    throw new Error('Không khởi tạo được hộp thoại chọn ảnh Google Drive.');
  }

  const pickerOrigin =
    (window.location as unknown as { ancestorOrigins?: DOMStringList }).ancestorOrigins?.length
      ? (window.location as unknown as { ancestorOrigins: DOMStringList }).ancestorOrigins[
          (window.location as unknown as { ancestorOrigins: DOMStringList }).ancestorOrigins.length - 1
        ]
      : window.location.origin;

  const apiKey = getConfiguredPickerKey();
  const appId = getConfiguredClientId().split('-')[0];

  return new Promise<PickedDriveFile[]>((resolve, reject) => {
    try {
      const view = new pickerNs.DocsView(pickerNs.ViewId.DOCS_IMAGES)
        .setIncludeFolders(true)
        .setSelectFolderEnabled(false);

      const builder = new pickerNs.PickerBuilder()
        .addView(view)
        .enableFeature(pickerNs.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(accessToken)
        .setOrigin(pickerOrigin)
        .setTitle('Chọn ảnh học sinh từ Google Drive')
        .setCallback((data: any) => {
          if (data.action === pickerNs.Action.PICKED) {
            const docs = (data.docs || []).map((doc: any) => ({
              id: String(doc.id),
              name: String(doc.name || 'image.jpg'),
              mimeType: String(doc.mimeType || 'image/jpeg'),
            }));
            resolve(docs);
          } else if (data.action === pickerNs.Action.CANCEL) {
            resolve([]);
          }
        });

      if (/^\d+$/.test(appId)) {
        builder.setAppId(appId);
      }
      if (apiKey) {
        builder.setDeveloperKey(apiKey);
      }
      builder.build().setVisible(true);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export interface ExportDriveResult {
  folderId: string;
  folderUrl: string;
  exportedFiles: Array<{ photoId: string; fileId: string; fileName: string }>;
  uploadedCount: number;
  copiedCount: number;
  skippedCount: number;
}

export async function exportStudentFolderToDrive(params: {
  albumTitle: string;
  studentName: string;
  photos: PhotoRecord[];
  getBlobForPhoto: (photo: PhotoRecord) => Promise<Blob | null>;
  onProgress?: (current: number, total: number, fileName: string) => void;
}): Promise<ExportDriveResult> {
  const { albumTitle, studentName, photos, getBlobForPhoto, onProgress } = params;
  const albumFolder = await ensureAlbumFolder(albumTitle);
  const studentFolder = await findOrCreateFolder(studentName, albumFolder.id);
  const existingNames = await listChildFileNames(studentFolder.id);

  const exportedFiles: Array<{ photoId: string; fileId: string; fileName: string }> = [];
  let uploadedCount = 0;
  let copiedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    onProgress?.(i + 1, photos.length, photo.fileName);

    if (existingNames.has(photo.fileName)) {
      // Find existing file ID so share gallery stays accurate
      const q = `'${escapeDriveQuery(studentFolder.id)}' in parents and name = '${escapeDriveQuery(photo.fileName)}' and trashed = false`;
      const found = await fetchWorkspaceApi<DriveListResponse>(
        `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`
      );
      if (found.files?.[0]?.id) {
        exportedFiles.push({
          photoId: photo.id,
          fileId: found.files[0].id,
          fileName: photo.fileName,
        });
      }
      skippedCount++;
      continue;
    }

    if (photo.driveFileId) {
      const copied = await copyDriveFileToFolder(photo.driveFileId, photo.fileName, studentFolder.id);
      exportedFiles.push({ photoId: photo.id, fileId: copied.id, fileName: photo.fileName });
      copiedCount++;
      existingNames.add(photo.fileName);
    } else {
      const blob = await getBlobForPhoto(photo);
      if (!blob) {
        skippedCount++;
        continue;
      }
      const uploaded = await uploadImageToDrive(blob, photo.fileName, studentFolder.id);
      exportedFiles.push({ photoId: photo.id, fileId: uploaded.id, fileName: photo.fileName });
      uploadedCount++;
      existingNames.add(photo.fileName);
    }
  }

  return {
    folderId: studentFolder.id,
    folderUrl: studentFolder.url,
    exportedFiles,
    uploadedCount,
    copiedCount,
    skippedCount,
  };
}

/**
 * Only invoke from a confirmed role="dialog" action!
 */
export async function grantAnyoneReaderPermissions(ids: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  for (const id of uniqueIds) {
    await fetchWorkspaceApi(`${DRIVE_API}/files/${encodeURIComponent(id)}/permissions`, {
      method: 'POST',
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    });
  }
}

/**
 * Only invoke from a confirmed role="dialog" action!
 */
export async function revokeAnyoneReaderPermissions(ids: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  for (const id of uniqueIds) {
    const perms = await fetchWorkspaceApi<{ permissions?: Array<{ id: string; type: string }> }>(
      `${DRIVE_API}/files/${encodeURIComponent(id)}/permissions?fields=permissions(id,type)`
    );
    const anyonePerms = (perms.permissions || []).filter((p) => p.type === 'anyone');
    for (const perm of anyonePerms) {
      await fetchWorkspaceApi(
        `${DRIVE_API}/files/${encodeURIComponent(id)}/permissions/${encodeURIComponent(perm.id)}`,
        { method: 'DELETE' }
      );
    }
  }
}
