export const OFFICIAL_DOMAINS = [
  'https://worldwin447.com',
  'https://worldwin447.pk',
  'https://worldwin447.vercel.app',
] as const;

export const PRIMARY_APP_URL = 'https://worldwin447.com';
export const VERCEL_APP_URL = 'https://worldwin447.vercel.app';
export const PK_APP_URL = 'https://worldwin447.pk';

export const DEFAULT_LIVE_BACKEND_URL =
  'https://ais-pre-rvl264mcnawqfydwwqmgjb-14466554242.asia-northeast1.run.app';

const OFFICIAL_HOSTNAMES = new Set([
  'worldwin447.com',
  'www.worldwin447.com',
  'worldwin447.pk',
  'www.worldwin447.pk',
  'worldwin447.vercel.app',
  'www.worldwin447.vercel.app',
]);

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export function isOfficialPublicHost(hostname?: string): boolean {
  const host = (hostname || (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase();
  return OFFICIAL_HOSTNAMES.has(host) || /(^|\.)vercel\.app$/i.test(host);
}

/**
 * Canonical public website URL for sharing, referrals, and verification notices.
 * Uses the active official domain (worldwin447.com / worldwin447.pk / worldwin447.vercel.app)
 * when running on one, or VITE_PUBLIC_APP_URL, defaulting to https://worldwin447.vercel.app.
 */
export function getPublicAppUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL
      ? String(import.meta.env.VITE_PUBLIC_APP_URL).trim()
      : '';
  if (typeof window !== 'undefined' && isOfficialPublicHost(window.location.hostname)) {
    return stripTrailingSlash(window.location.origin);
  }
  if (configured && /^https?:\/\//i.test(configured)) {
    return stripTrailingSlash(configured);
  }
  return VERCEL_APP_URL;
}

export function getShareInviteUrl(referralCode?: string | null): string {
  const base = getPublicAppUrl();
  const cleanCode = (referralCode || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  return cleanCode ? `${base}/?ref=${cleanCode}` : base;
}

/**
 * Base URL for Express/API calls. Empty string uses same-origin `/api/...`.
 */
export function getApiBaseUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  if (configured && /^https?:\/\//i.test(configured)) {
    return stripTrailingSlash(configured);
  }
  return '';
}

export function getApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function getFallbackBackendApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${DEFAULT_LIVE_BACKEND_URL}${normalizedPath}`;
}

/**
 * WebSocket URL for real-time game state & admin previews.
 * On Vercel / custom domain deployments (worldwin447.com, worldwin447.pk, worldwin447.vercel.app)
 * where same-origin WS upgrade is unavailable, routes WebSocket traffic to the live backend.
 */
export function getLiveWsUrl(): string {
  const configuredWs =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_WS_URL
      ? String(import.meta.env.VITE_WS_URL).trim()
      : '';
  if (configuredWs && /^wss?:\/\//i.test(configuredWs)) {
    return configuredWs;
  }

  const apiBase = getApiBaseUrl();
  if (apiBase) {
    return `${apiBase.replace(/^http/i, 'ws')}/ws`;
  }

  if (isOfficialPublicHost()) {
    return `${DEFAULT_LIVE_BACKEND_URL.replace(/^http/i, 'ws')}/ws`;
  }

  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  return `${DEFAULT_LIVE_BACKEND_URL.replace(/^http/i, 'ws')}/ws`;
}
