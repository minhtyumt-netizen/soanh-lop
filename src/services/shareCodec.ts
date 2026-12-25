import type { ParentSharePayload } from '../types';

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isValidDriveId(id: string): boolean {
  return DRIVE_ID_REGEX.test(id);
}

export function encodeParentShareHash(payload: ParentSharePayload): string {
  const sanitized: ParentSharePayload = {
    s: payload.s.trim().slice(0, 100),
    a: payload.a.trim().slice(0, 120),
    ...(payload.f && isValidDriveId(payload.f) ? { f: payload.f } : {}),
    ...(payload.m?.trim() ? { m: payload.m.trim().slice(0, 300) } : {}),
    p: payload.p
      .filter(([id]) => isValidDriveId(id))
      .slice(0, 80)
      .map(([id, name]) => [id, String(name || 'anh.jpg').slice(0, 100)]),
  };

  const json = JSON.stringify(sanitized);
  const encoded = bytesToBase64Url(new TextEncoder().encode(json));
  return `#/xem/${encoded}`;
}

export function decodeParentShareHash(hash: string): ParentSharePayload | null {
  const prefix = '#/xem/';
  if (!hash.startsWith(prefix)) return null;
  const encoded = hash.slice(prefix.length).trim();
  if (!encoded || encoded.length > 24_000) return null;

  try {
    const json = new TextDecoder().decode(base64UrlToBytes(encoded));
    const parsed = JSON.parse(json) as Partial<ParentSharePayload>;
    if (
      !parsed ||
      typeof parsed.s !== 'string' ||
      typeof parsed.a !== 'string' ||
      !Array.isArray(parsed.p)
    ) {
      return null;
    }

    const safePhotos: Array<[string, string]> = [];
    for (const entry of parsed.p.slice(0, 80)) {
      if (
        Array.isArray(entry) &&
        entry.length >= 2 &&
        typeof entry[0] === 'string' &&
        isValidDriveId(entry[0])
      ) {
        safePhotos.push([entry[0], String(entry[1] || 'anh.jpg').slice(0, 100)]);
      }
    }

    const folderId =
      typeof parsed.f === 'string' && isValidDriveId(parsed.f) ? parsed.f : undefined;

    if (!folderId && safePhotos.length === 0) return null;

    return {
      s: parsed.s.trim().slice(0, 100),
      a: parsed.a.trim().slice(0, 120),
      ...(folderId ? { f: folderId } : {}),
      ...(typeof parsed.m === 'string' && parsed.m.trim()
        ? { m: parsed.m.trim().slice(0, 300) }
        : {}),
      p: safePhotos,
    };
  } catch {
    return null;
  }
}

export function buildParentShareUrl(payload: ParentSharePayload): string {
  const base = window.location.href.split('#')[0];
  return `${base}${encodeParentShareHash(payload)}`;
}
