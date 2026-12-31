export type LocationFailureCode =
  | 'LOCATION_PERMISSION_DENIED'
  | 'LOCATION_GPS_DISABLED'
  | 'LOCATION_TIMEOUT'
  | 'LOCATION_UNAVAILABLE';

const LOCATION_MESSAGES: Record<LocationFailureCode, string> = {
  LOCATION_PERMISSION_DENIED:
    'Location permission denied. Allow location access or search for an address instead.',
  LOCATION_GPS_DISABLED: 'GPS is disabled. Turn on location services and try again.',
  LOCATION_TIMEOUT: 'Timed out waiting for GPS. Move to an open area and try again.',
  LOCATION_UNAVAILABLE: 'Could not get current location. Try again.',
};

const LOCATION_CODES = new Set<string>(Object.keys(LOCATION_MESSAGES));

export class LocationError extends Error {
  readonly code: LocationFailureCode;

  constructor(code: LocationFailureCode, message?: string) {
    super(message?.trim() || LOCATION_MESSAGES[code]);
    this.name = 'LocationError';
    this.code = code;
  }
}

export function locationErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code?: unknown }).code ?? '');
    if (LOCATION_CODES.has(code)) {
      const message = error instanceof Error ? error.message.trim() : '';
      return message || LOCATION_MESSAGES[code as LocationFailureCode];
    }
  }
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  return LOCATION_MESSAGES.LOCATION_UNAVAILABLE;
}

export function mapLocationFailure(code: number, message?: string): LocationError {
  if (code === 1) return new LocationError('LOCATION_PERMISSION_DENIED');
  if (code === 2) return new LocationError('LOCATION_GPS_DISABLED');
  if (code === 3) return new LocationError('LOCATION_TIMEOUT');
  return new LocationError('LOCATION_UNAVAILABLE', message);
}
