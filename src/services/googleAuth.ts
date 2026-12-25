declare global {
  interface ImportMeta {
    readonly env?: Record<string, string>;
  }
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (res: {
              access_token?: string;
              expires_in?: number;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type: string; message?: string }) => void;
          }) => { requestAccessToken: (cfg?: { prompt?: string }) => void };
          revoke: (token: string, done?: () => void) => void;
        };
      };
      picker?: any;
    };
    gapi?: any;
  }
}

export const SCOPES: string[] = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
];

const CLIENT_ID_STORAGE_KEY = 'soanh_google_client_id';
const PICKER_KEY_STORAGE_KEY = 'soanh_google_picker_key';
const CLIENT_ID_REGEX = /^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;

const DEFAULT_EXPIRY_S = 3599;
const EXPIRY_BUFFER_S = 300;
const AUTH_TIMEOUT_MS = 60_000;

let tokenClient: { requestAccessToken: (cfg?: { prompt?: string }) => void } | null = null;
let inFlightRequest: Promise<string> | null = null;
let authInitialized = false;
let initializedClientId = '';

// In-memory token cache only — NEVER store access tokens in localStorage, sessionStorage, or IndexedDB.
let cachedAccessToken: string | null = null;
let tokenExpiryTime: number | null = null;
let pendingResolve: ((token: string) => void) | null = null;
let pendingReject: ((err: Error) => void) | null = null;

type AuthListener = (connected: boolean) => void;
const authListeners = new Set<AuthListener>();

function notifyAuthListeners(): void {
  const connected = hasValidAccessToken();
  for (const listener of authListeners) {
    listener(connected);
  }
}

export function subscribeGoogleAuth(listener: AuthListener): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

export function isValidClientId(value: string): boolean {
  return CLIENT_ID_REGEX.test(value.trim());
}

export function getConfiguredClientId(): string {
  try {
    const saved = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY)?.trim() || '';
    if (saved && isValidClientId(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  const envId = import.meta.env?.VITE_GOOGLE_CLIENT_ID?.trim() || '';
  if (envId && !envId.includes('YOUR_CLIENT_ID') && isValidClientId(envId)) {
    return envId;
  }
  return '';
}

export function isGoogleClientConfigured(): boolean {
  return Boolean(getConfiguredClientId());
}

export function savePublicClientId(clientId: string): void {
  const trimmed = clientId.trim();
  if (!trimmed) {
    try {
      window.localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
    } catch {
      // Ignore
    }
    authInitialized = false;
    initializedClientId = '';
    tokenClient = null;
    clearAccessToken();
    return;
  }
  if (!isValidClientId(trimmed)) {
    throw new Error(
      'Client ID không hợp lệ. Vui lòng nhập đúng định dạng xxxxx.apps.googleusercontent.com'
    );
  }
  try {
    window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, trimmed);
  } catch {
    throw new Error('Không thể lưu Client ID trên trình duyệt này.');
  }
  if (initializedClientId !== trimmed) {
    authInitialized = false;
    initializedClientId = '';
    tokenClient = null;
    clearAccessToken();
  }
}

export function getConfiguredPickerKey(): string {
  try {
    const saved = window.localStorage.getItem(PICKER_KEY_STORAGE_KEY)?.trim() || '';
    if (saved) return saved;
  } catch {
    // Ignore storage access errors
  }
  return import.meta.env?.VITE_GOOGLE_API_KEY?.trim() || '';
}

export function savePublicPickerKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  try {
    if (!trimmed) {
      window.localStorage.removeItem(PICKER_KEY_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PICKER_KEY_STORAGE_KEY, trimmed);
    }
  } catch {
    // Ignore
  }
}

export function setAccessToken(token: string, expiresInSeconds = DEFAULT_EXPIRY_S): void {
  cachedAccessToken = token;
  tokenExpiryTime = Date.now() + (expiresInSeconds - EXPIRY_BUFFER_S) * 1000;
  notifyAuthListeners();
}

export function hasValidAccessToken(): boolean {
  return Boolean(cachedAccessToken && tokenExpiryTime && Date.now() < tokenExpiryTime);
}

export function initGoogleAuth(clientId = getConfiguredClientId()): void {
  if (typeof window === 'undefined' || !window.google?.accounts?.oauth2) return;
  if (!clientId) return;
  if (authInitialized && initializedClientId === clientId) return;

  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES.join(' '),
    callback: (res) => {
      const [resolve, reject] = [pendingResolve, pendingReject];
      pendingResolve = pendingReject = null;
      if (res.error) {
        return reject?.(new Error(res.error_description || res.error));
      }
      if (!res.access_token) {
        return reject?.(new Error('Google không trả về phiên xác thực hợp lệ.'));
      }
      if (!resolve) return;
      setAccessToken(res.access_token, res.expires_in || DEFAULT_EXPIRY_S);
      resolve(res.access_token);
    },
    error_callback: (err) => {
      const reject = pendingReject;
      pendingResolve = pendingReject = null;
      reject?.(new Error(err.message || err.type || 'popup_closed_or_blocked'));
    },
  });
  initializedClientId = clientId;
  authInitialized = true;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
  tokenExpiryTime = null;
  const reject = pendingReject;
  pendingResolve = pendingReject = inFlightRequest = null;
  notifyAuthListeners();
  reject?.(new Error('Authentication cleared'));
}

export function revokeAccessToken(): void {
  const token = cachedAccessToken;
  clearAccessToken();
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token, () => {});
  }
}

export async function getAccessToken(
  options: { interactive?: boolean; prompt?: string } = { interactive: true }
): Promise<string> {
  if (hasValidAccessToken() && cachedAccessToken) return cachedAccessToken;
  if (!options.interactive) throw new Error('Not authenticated');

  const clientId = getConfiguredClientId();
  if (!clientId) {
    throw new Error('Chưa cấu hình Google OAuth Client ID. Vui lòng mở Cài đặt Google Drive.');
  }

  if (!authInitialized || initializedClientId !== clientId) {
    initGoogleAuth(clientId);
  }
  if (!tokenClient) {
    throw new Error(
      'Chưa tải được thư viện đăng nhập Google. Vui lòng kiểm tra kết nối mạng và thử lại.'
    );
  }
  if (inFlightRequest) return inFlightRequest;

  const client = tokenClient;
  inFlightRequest = new Promise<string>((resolve, reject) => {
    const tid = window.setTimeout(() => {
      if (!pendingReject) return;
      pendingResolve = pendingReject = inFlightRequest = null;
      reject(new Error('Hết thời gian chờ cửa sổ đăng nhập Google. Vui lòng thử lại.'));
    }, AUTH_TIMEOUT_MS);

    pendingResolve = (t) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      resolve(t);
    };
    pendingReject = (e) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      reject(e);
    };
    try {
      client.requestAccessToken(options.prompt !== undefined ? { prompt: options.prompt } : {});
    } catch (err) {
      window.clearTimeout(tid);
      pendingResolve = pendingReject = inFlightRequest = null;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
  return inFlightRequest;
}

export async function fetchWorkspaceApi<T = unknown>(
  url: string,
  init: RequestInit = {},
  options: { interactive?: boolean } = { interactive: true }
): Promise<T> {
  const token = await getAccessToken({ interactive: options.interactive });
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Phiên kết nối Google Drive đã hết hạn. Vui lòng kết nối lại.');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Lỗi Google Drive API (${res.status}): ${text || res.statusText}`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}
