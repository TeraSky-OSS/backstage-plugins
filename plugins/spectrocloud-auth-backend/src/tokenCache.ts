/**
 * Shared in-memory cache for HS256 session tokens.
 * This is a workaround since backend plugins can't directly import from each other.
 * Both auth-backend and spectrocloud-backend will use this shared cache.
 */

// Use a global variable to share the cache across plugins
const GLOBAL_CACHE_KEY = '__SPECTROCLOUD_TOKEN_CACHE__';

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
}

function getGlobalCache(): Map<string, TokenCacheEntry> {
  if (!(global as any)[GLOBAL_CACHE_KEY]) {
    (global as any)[GLOBAL_CACHE_KEY] = new Map<string, TokenCacheEntry>();
  }
  return (global as any)[GLOBAL_CACHE_KEY];
}

/**
 * Emails are compared case-insensitively.
 */
function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Store the HS256 session token for a user.
 *
 * Callers must only pass an email that was verified for the user the token
 * belongs to (e.g. the Palette ID token claims after the OIDC code exchange).
 */
export function storeSessionToken(email: string, token: string, expiresAt: number): void {
  const cache = getGlobalCache();
  cache.set(normalizeEmail(email), { token, expiresAt });
}

/**
 * Get the HS256 session token for a user by email.
 *
 * SECURITY: the email must come from the verified identity of the caller,
 * never directly from client supplied input such as a request header.
 */
export function getSessionTokenByEmail(email: string): string | undefined {
  const cache = getGlobalCache();
  // Entries written by older versions may not be normalized
  const key = cache.has(email) ? email : normalizeEmail(email);
  const entry = cache.get(key);

  if (!entry) {
    return undefined;
  }

  // Check if expired
  const now = Math.floor(Date.now() / 1000);
  if (now > entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }

  return entry.token;
}
