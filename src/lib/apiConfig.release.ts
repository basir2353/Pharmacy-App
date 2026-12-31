import { trimApiBase } from './apiConfig.shared';

/**
 * RELEASE BLOCKER — production HTTPS API origin.
 * Release bundles include this endpoint only. Cleartext HTTP is not allowed.
 */
export const PRODUCTION_API_BASE_URL = 'https://hera-api-production-fd853786.up.railway.app';
export const DEV_LAN_API_BASE_URL = '';
export const RELEASE_API_CONFIG_HELP =
  'Set PRODUCTION_API_BASE_URL in src/lib/apiConfig.release.ts to your real HTTPS backend origin before shipping.';

export function isReleaseApiUnconfigured() {
  return !PRODUCTION_API_BASE_URL.trim();
}

export function resolveApiCandidates(): string[] {
  const production = trimApiBase(PRODUCTION_API_BASE_URL);
  if (!production) return [];
  if (!production.startsWith('https://')) {
    throw new Error(
      'PRODUCTION_API_BASE_URL must use HTTPS (https://…). Cleartext HTTP is not allowed in release builds.',
    );
  }
  return [production];
}

/** Release has no local candidates; the requested (production HTTPS) timeout applies. */
export function resolveApiCandidateTimeoutMs(_base: string, requestedTimeoutMs: number): number {
  return requestedTimeoutMs;
}
