import type { Address, AddressInput, GeocodedPlace } from '../types';
import { isPakistanCountry } from './addressComplete';
import type { PendingAddressMapResult } from './pendingAddressMap';

/**
 * Shared editable address shape used by GPS, map and typed-search flows.
 * All three methods normalize into this shape before saving.
 */
export type AddressDraft = {
  label: string;
  recipientName: string;
  houseNo: string;
  street: string;
  area: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  landmark: string;
  deliveryInstructions: string;
  phone: string;
  line: string;
  latitude: number | null;
  longitude: number | null;
  isDefault: boolean;
};

export function validCoordinatePair(
  latitude: unknown,
  longitude: unknown,
): { latitude: number; longitude: number } | null {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }
  return { latitude, longitude };
}

function trimmed(value: string | null | undefined): string {
  return String(value ?? '').trim();
}

export function emptyAddressDraft(): AddressDraft {
  return {
    label: 'Home',
    recipientName: '',
    houseNo: '',
    street: '',
    area: '',
    city: '',
    state: '',
    country: '',
    postalCode: '',
    landmark: '',
    deliveryInstructions: '',
    phone: '',
    line: '',
    latitude: null,
    longitude: null,
    isDefault: false,
  };
}

export function addressToDraft(item: Address): AddressDraft {
  const coords = validCoordinatePair(
    item.latitude ?? item.lat ?? null,
    item.longitude ?? item.lng ?? null,
  );
  return {
    label: item.label || 'Home',
    recipientName: item.recipientName || '',
    houseNo: item.houseNo || '',
    street: item.street || '',
    area: item.subCity || item.area || '',
    city: item.city || '',
    state: item.state || '',
    country: item.country || '',
    postalCode: item.postalCode || '',
    landmark: item.landmark || '',
    deliveryInstructions: item.deliveryInstructions || '',
    phone: item.phone || '',
    line: item.line || '',
    latitude: coords?.latitude ?? null,
    longitude: coords?.longitude ?? null,
    isDefault: Boolean(item.isDefault),
  };
}

/** Map Nominatim state spellings onto the exact regions accepted by the backend. */
export function normalizeGeocodedRegion(value: string | null | undefined): string {
  const raw = trimmed(value);
  if (!raw) return '';
  const normalized = raw
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();
  if (normalized === 'ict' || normalized.includes('islamabad')) {
    return 'Islamabad Capital Territory';
  }
  if (normalized.includes('gilgit')) return 'Gilgit-Baltistan';
  if (normalized.includes('azad') || normalized.includes('kashmir')) {
    return 'Azad Jammu & Kashmir';
  }
  if (
    normalized.includes('khyber') ||
    normalized.includes('pakhtunkhwa') ||
    normalized === 'kpk' ||
    normalized === 'nwfp'
  ) {
    return 'Khyber Pakhtunkhwa';
  }
  if (normalized.includes('punjab')) return 'Punjab';
  if (normalized.includes('sindh')) return 'Sindh';
  if (normalized.includes('baloch') || normalized.includes('baluch')) {
    return 'Balochistan';
  }
  return raw;
}

export function normalizeGeocodedCountry(value: string | null | undefined): string {
  const raw = trimmed(value);
  if (!raw) return '';
  return isPakistanCountry(raw) ? 'Pakistan' : raw;
}

/**
 * Apply a GPS/map/search geocoded place. Location-derived fields are replaced
 * (never merged with stale values from a previously selected city) while
 * personal details such as recipient, house number, phone and label stay.
 */
export function applyPlaceToDraft(
  draft: AddressDraft,
  place: GeocodedPlace,
): AddressDraft {
  const coords = validCoordinatePair(place.latitude, place.longitude);
  if (!coords) return draft;
  const street = trimmed(place.street);
  const area = trimmed(place.subCity);
  const city = trimmed(place.city);
  const state = normalizeGeocodedRegion(place.state);
  const country = normalizeGeocodedCountry(place.country);
  const postalCode = trimmed(place.postalCode);
  const composed = [street, area, city, state, postalCode, country]
    .filter(Boolean)
    .join(', ');
  const line = trimmed(place.displayName) || composed;
  return {
    ...draft,
    street,
    area,
    city,
    state,
    country,
    postalCode,
    line,
    latitude: coords.latitude,
    longitude: coords.longitude,
  };
}

/**
 * Clear location-derived fields and pin while preserving personal fields.
 * Used when a selected coordinate cannot be kept (for example outside Pakistan).
 */
export function clearDraftLocation(draft: AddressDraft): AddressDraft {
  return {
    ...draft,
    street: '',
    area: '',
    city: '',
    state: '',
    country: '',
    postalCode: '',
    line: '',
    latitude: null,
    longitude: null,
  };
}

/**
 * Keep only the pin and personal fields when reverse geocoding fails; never
 * keep stale city/area/street text from a previously selected location.
 */
export function applyCoordsToDraft(
  draft: AddressDraft,
  coords: { latitude: number; longitude: number },
): AddressDraft {
  const valid = validCoordinatePair(coords.latitude, coords.longitude);
  if (!valid) return draft;
  return {
    ...clearDraftLocation(draft),
    latitude: valid.latitude,
    longitude: valid.longitude,
  };
}

/** Convert the map screen's pending result into a place for applyPlaceToDraft. */
export function placeFromMapResult(result: PendingAddressMapResult): GeocodedPlace {
  const detailLine = [
    trimmed(result.street),
    trimmed(result.subCity),
    trimmed(result.city),
    trimmed(result.state),
    trimmed(result.postalCode),
    trimmed(result.country),
  ]
    .filter(Boolean)
    .join(', ');
  const line = trimmed(result.line) || detailLine;
  return {
    displayName:
      line ||
      `${result.latitude.toFixed(5)}, ${result.longitude.toFixed(5)}`,
    street: trimmed(result.street),
    subCity: trimmed(result.subCity),
    city: trimmed(result.city),
    state: trimmed(result.state),
    country: trimmed(result.country),
    postalCode: trimmed(result.postalCode),
    latitude: result.latitude,
    longitude: result.longitude,
  };
}

/** Build the single normalized payload shared by GPS, map and typed-address saves. */
export function buildAddressInput(
  draft: AddressDraft,
  options?: { forceDefault?: boolean },
): AddressInput {
  const area = draft.area.trim();
  const coords = validCoordinatePair(draft.latitude, draft.longitude);
  const composedLine = [
    draft.houseNo,
    draft.street,
    area,
    draft.city,
    draft.state,
    draft.postalCode,
    draft.country,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
  return {
    label: draft.label.trim(),
    recipientName: draft.recipientName.trim(),
    houseNo: draft.houseNo.trim(),
    street: draft.street.trim(),
    area,
    subCity: area,
    city: draft.city.trim(),
    state: draft.state.trim(),
    country: draft.country.trim(),
    postalCode: draft.postalCode.trim(),
    landmark: draft.landmark.trim(),
    deliveryInstructions: draft.deliveryInstructions.trim(),
    phone: draft.phone.trim(),
    // Always save a formatted address that matches the structured fields.
    line: composedLine || draft.line.trim() || undefined,
    latitude: coords ? coords.latitude : null,
    longitude: coords ? coords.longitude : null,
    isDefault: Boolean(draft.isDefault || options?.forceDefault),
  };
}
