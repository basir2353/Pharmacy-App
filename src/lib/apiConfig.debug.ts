import { Platform } from 'react-native';

import {
  buildDebugApiCandidates,
  resolveDebugCandidateTimeoutMs,
} from './apiConfig.debugPolicy';

/**
 * Optional local Wi-Fi API origin for **development only** (e.g. `http://192.168.x.x:4000`).
 * Leave empty to rely on `adb reverse` / localhost. Never used in release builds.
 */
export const DEV_LAN_API_BASE_URL = '';
export const PRODUCTION_API_BASE_URL = 'https://hera-api-production-fd853786.up.railway.app';
export const RELEASE_API_CONFIG_HELP =
  'The API is not configured. Check the local Debug backend or the production API configuration.';

export function isReleaseApiUnconfigured() {
  return false;
}

/** Debug: localhost / emulator first, optional LAN override, then production HTTPS. */
export function resolveApiCandidates(): string[] {
  return buildDebugApiCandidates(Platform.OS, DEV_LAN_API_BASE_URL, PRODUCTION_API_BASE_URL);
}

/** Local Debug candidates fail over quickly; Railway HTTPS keeps the full requested timeout. */
export function resolveApiCandidateTimeoutMs(base: string, requestedTimeoutMs: number): number {
  return resolveDebugCandidateTimeoutMs(base, requestedTimeoutMs, PRODUCTION_API_BASE_URL);
}
