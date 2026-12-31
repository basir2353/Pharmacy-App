/** Pure helpers shared by the Debug/Release API config variants. */

export const DEFAULT_API_REQUEST_TIMEOUT_MS = 20000;

export function trimApiBase(url: string) {
  return url.trim().replace(/\/+$/, '');
}
