import { Platform } from 'react-native';

/**
 * Optional local Wi-Fi API origin for **development only** (e.g. `http://192.168.x.x:4000`).
 * Leave empty to rely on `adb reverse` / localhost. Never used in release builds.
 */
export const DEV_LAN_API_BASE_URL = '';
export const PRODUCTION_API_BASE_URL = 'https://hera-api-production-fd853786.up.railway.app';
export const RELEASE_API_CONFIG_HELP =
  'The API is not configured. Check the local Debug backend or the production API configuration.';

function trimBase(url: string) {
  return url.trim().replace(/\/+$/, '');
}

export function isReleaseApiUnconfigured() {
  return false;
}

/** Debug: localhost / emulator first, optional LAN override, then production HTTPS. */
export function resolveApiCandidates(): string[] {
  const candidates: string[] = [];
  if (Platform.OS === 'android') {
    candidates.push('http://127.0.0.1:4000', 'http://10.0.2.2:4000');
  } else {
    candidates.push('http://localhost:4000');
  }
  const lan = trimBase(DEV_LAN_API_BASE_URL);
  if (lan) candidates.push(lan);
  const production = trimBase(PRODUCTION_API_BASE_URL);
  if (production) candidates.push(production);
  return candidates;
}
