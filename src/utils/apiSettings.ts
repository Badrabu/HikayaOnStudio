export const DEFAULT_PROXY_URL =
  'https://hikayah-media-proxy.tri9olista.workers.dev';

export const PROXY_URL_STORAGE_KEY = 'hikayah_media_proxy_url_v1';
export const NVIDIA_NIM_API_KEY_STORAGE_KEY = 'hikayah_nvidia_nim_api_key_v1';
export const HF_TOKEN_STORAGE_KEY = 'hikayah_hf_token_v1';
export const CF_ACCOUNT_ID_STORAGE_KEY = 'hikayah_cf_account_id_v1';
export const CF_API_TOKEN_STORAGE_KEY = 'hikayah_cf_api_token_v1';

export interface FallbackImageApiKeys {
  proxyUrl: string;
  nvidiaApiKey: string;
  hfToken: string;
  cloudflareAccountId: string;
  cloudflareApiToken: string;
}

/**
 * Normalizes and validates a user-supplied proxy base URL.
 * Allows HTTPS URLs (and http://localhost / http://127.0.0.1 for local testing),
 * rejecting unsafe schemes (javascript:, data:, file:, etc.) and stripping trailing slashes.
 */
export function normalizeProxyUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) {
      return '';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function getMediaProxyUrl(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_PROXY_URL;
  }
  try {
    const stored = window.localStorage.getItem(PROXY_URL_STORAGE_KEY);
    if (stored === null) {
      return DEFAULT_PROXY_URL;
    }
    if (stored.trim() === '') {
      return '';
    }
    return normalizeProxyUrl(stored);
  } catch {
    return DEFAULT_PROXY_URL;
  }
}

export function saveMediaProxyUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  const normalized = trimmed ? normalizeProxyUrl(trimmed) : '';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROXY_URL_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage quota / privacy mode restrictions
    }
  }
  return normalized;
}

export function getFallbackImageApiKeys(): FallbackImageApiKeys {
  if (typeof window === 'undefined') {
    return {
      proxyUrl: DEFAULT_PROXY_URL,
      nvidiaApiKey: '',
      hfToken: '',
      cloudflareAccountId: '',
      cloudflareApiToken: '',
    };
  }
  try {
    return {
      proxyUrl: getMediaProxyUrl(),
      nvidiaApiKey: (
        window.localStorage.getItem(NVIDIA_NIM_API_KEY_STORAGE_KEY) || ''
      ).trim(),
      hfToken: (window.localStorage.getItem(HF_TOKEN_STORAGE_KEY) || '').trim(),
      cloudflareAccountId: (
        window.localStorage.getItem(CF_ACCOUNT_ID_STORAGE_KEY) || ''
      ).trim(),
      cloudflareApiToken: (
        window.localStorage.getItem(CF_API_TOKEN_STORAGE_KEY) || ''
      ).trim(),
    };
  } catch {
    return {
      proxyUrl: DEFAULT_PROXY_URL,
      nvidiaApiKey: '',
      hfToken: '',
      cloudflareAccountId: '',
      cloudflareApiToken: '',
    };
  }
}

export function saveFallbackImageApiKeys(
  keys: Partial<FallbackImageApiKeys>
): FallbackImageApiKeys {
  const resolvedProxyUrl =
    keys.proxyUrl !== undefined
      ? normalizeProxyUrl(keys.proxyUrl)
      : getMediaProxyUrl();

  const sanitized: FallbackImageApiKeys = {
    proxyUrl: resolvedProxyUrl,
    nvidiaApiKey: (keys.nvidiaApiKey || '').trim(),
    hfToken: (keys.hfToken || '').trim(),
    cloudflareAccountId: (keys.cloudflareAccountId || '').trim(),
    cloudflareApiToken: (keys.cloudflareApiToken || '').trim(),
  };

  if (typeof window !== 'undefined') {
    try {
      if (keys.proxyUrl !== undefined) {
        window.localStorage.setItem(PROXY_URL_STORAGE_KEY, sanitized.proxyUrl);
      }
      const entries: Array<[string, string]> = [
        [NVIDIA_NIM_API_KEY_STORAGE_KEY, sanitized.nvidiaApiKey],
        [HF_TOKEN_STORAGE_KEY, sanitized.hfToken],
        [CF_ACCOUNT_ID_STORAGE_KEY, sanitized.cloudflareAccountId],
        [CF_API_TOKEN_STORAGE_KEY, sanitized.cloudflareApiToken],
      ];
      for (const [storageKey, value] of entries) {
        if (value) {
          window.localStorage.setItem(storageKey, value);
        } else {
          window.localStorage.removeItem(storageKey);
        }
      }
    } catch {
      // Ignore storage quota / privacy mode restrictions
    }
  }

  return sanitized;
}

export function clearFallbackImageApiKeys(): void {
  saveFallbackImageApiKeys({
    nvidiaApiKey: '',
    hfToken: '',
    cloudflareAccountId: '',
    cloudflareApiToken: '',
  });
}

export function countConfiguredFallbackProviders(
  keys?: FallbackImageApiKeys
): number {
  const resolved = keys ?? getFallbackImageApiKeys();
  const hasNvidia = Boolean(resolved.nvidiaApiKey);
  const hasHf = Boolean(resolved.hfToken);
  const hasCf = Boolean(
    (resolved.cloudflareAccountId && resolved.cloudflareApiToken) ||
      resolved.proxyUrl
  );
  return (hasNvidia ? 1 : 0) + (hasHf ? 1 : 0) + (hasCf ? 1 : 0);
}
