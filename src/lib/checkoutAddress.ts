import type { Address } from '../types';

/**
 * Normalize delivery address coords for checkout payload.
 * Accepts either lat/lng or latitude/longitude; never invents coordinates.
 */
export function normalizeCheckoutAddressCoords(
  address: Partial<Address> | null | undefined,
): Partial<Address> | undefined {
  if (!address) return undefined;

  const latRaw = address.lat ?? address.latitude;
  const lngRaw = address.lng ?? address.longitude;

  const lat =
    typeof latRaw === 'number' && Number.isFinite(latRaw) && latRaw >= -90 && latRaw <= 90
      ? latRaw
      : null;
  const lng =
    typeof lngRaw === 'number' && Number.isFinite(lngRaw) && lngRaw >= -180 && lngRaw <= 180
      ? lngRaw
      : null;

  const hasPair = lat != null && lng != null;

  return {
    ...address,
    // Backend checkout persists lat/lng into addressJson for tracking destination.
    lat: hasPair ? lat : null,
    lng: hasPair ? lng : null,
    latitude: hasPair ? lat : null,
    longitude: hasPair ? lng : null,
  };
}
