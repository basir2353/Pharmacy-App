import { DEFAULT_API_REQUEST_TIMEOUT_MS, trimApiBase } from './apiConfig.shared';

/** Debug-only candidate and timeout policy; never imported by the Release config. */

export const LOCAL_DEBUG_API_TIMEOUT_MS = 3000;

export function buildDebugApiCandidates(
  platformOS: string,
  devLanApiBaseUrl: string,
  productionApiBaseUrl: string,
): string[] {
  const candidates: string[] = [];
  if (platformOS === 'android') {
    candidates.push('http://127.0.0.1:4000', 'http://10.0.2.2:4000');
  } else {
    candidates.push('http://localhost:4000');
  }
  const lan = trimApiBase(devLanApiBaseUrl);
  if (lan) candidates.push(lan);
  const production = trimApiBase(productionApiBaseUrl);
  if (production) candidates.push(production);
  return candidates;
}

/**
 * Ordinary requests to local Debug candidates get a short, bounded timeout so
 * fallback to Railway is quick. Explicit long timeouts (e.g. OCR) are preserved,
 * and the production HTTPS candidate keeps the normal timeout.
 */
export function resolveDebugCandidateTimeoutMs(
  base: string,
  requestedTimeoutMs: number,
  productionApiBaseUrl: string,
): number {
  const normalized = trimApiBase(base);
  const production = trimApiBase(productionApiBaseUrl);
  const isLocalDebug = Boolean(normalized) && normalized !== production;
  if (!isLocalDebug || requestedTimeoutMs > DEFAULT_API_REQUEST_TIMEOUT_MS) {
    return requestedTimeoutMs;
  }
  return Math.min(requestedTimeoutMs, LOCAL_DEBUG_API_TIMEOUT_MS);
}
