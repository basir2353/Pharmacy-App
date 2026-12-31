import type { Address, NearbyStoreOption, Pharmacy } from '../types';
import { catalogRefreshKey } from './requestKeys';

/** Central fallback for the platform-wide delivery radius in kilometres. */
export const DEFAULT_DELIVERY_RADIUS_KM = 1825;

/**
 * Resolve the platform-wide delivery radius from mobile config. Missing or
 * invalid values use the single central fallback; legacy values above the
 * supported maximum also normalize back to it.
 */
export function resolveDeliveryRadiusKm(value?: number | null): number {
  if (!finiteNumber(value) || value <= 0 || value > DEFAULT_DELIVERY_RADIUS_KM) {
    return DEFAULT_DELIVERY_RADIUS_KM;
  }
  return value;
}

export type StoreAddressQuery = {
  addressId?: string;
  lat?: number;
  lng?: number;
  city?: string;
  country?: string;
};

/** Raw store shape returned by GET /catalog/stores and GET /catalog/stores/:id. */
export type CatalogStorePayload = {
  id: string;
  code?: string;
  name: string;
  address: string;
  city?: string;
  area?: string;
  country?: string;
  openUntil?: string;
  rating?: number;
  phone?: string;
  pharmacist?: string;
  mapLat?: number | null;
  mapLng?: number | null;
  status?: string;
  isOpen?: boolean;
  acceptingOrders?: boolean;
  deliveryDistanceKm?: number | null;
  available?: boolean;
  deliveryUnavailableReason?: string | null;
  orderEligible?: boolean;
  orderEligibilityReason?: string | null;
  weeklyHours?: Pharmacy['weeklyHours'];
  closedDays?: string[];
};

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function storeDistanceLabel(distanceKm: number | null | undefined): string {
  return finiteNumber(distanceKm) ? `${distanceKm.toFixed(1)} km` : 'Nearby';
}

/**
 * Map a catalog store payload without dropping delivery eligibility fields.
 * Missing flags fail closed so stale/partial payloads never look orderable.
 */
export function mapCatalogStore(store: CatalogStorePayload): Pharmacy {
  const distanceKm = finiteNumber(store.deliveryDistanceKm)
    ? store.deliveryDistanceKm
    : null;
  return {
    id: store.id,
    name: store.name,
    distance: storeDistanceLabel(distanceKm),
    deliveryDistanceKm: distanceKm,
    openUntil: store.openUntil ?? '',
    rating: finiteNumber(store.rating) ? store.rating : 0,
    address: store.address ?? '',
    city: store.city ?? '',
    area: store.area ?? '',
    country: store.country ?? '',
    phone: store.phone ?? '',
    pharmacist: store.pharmacist ?? '',
    mapLat: finiteNumber(store.mapLat) ? store.mapLat : null,
    mapLng: finiteNumber(store.mapLng) ? store.mapLng : null,
    weeklyHours: store.weeklyHours ?? {},
    closedDays: Array.isArray(store.closedDays) ? store.closedDays : [],
    status: store.status,
    isOpen: store.isOpen,
    acceptingOrders: store.acceptingOrders,
    deliveryUnavailableReason: store.deliveryUnavailableReason ?? null,
    available: store.available === true,
    orderEligible: store.orderEligible === true,
    orderEligibilityReason: store.orderEligibilityReason ?? null,
  };
}

/**
 * Client mirror of the backend platform-wide delivery radius. Fails closed
 * when either the store or customer coordinates/distance are missing or
 * invalid. Exactly the configured radius remains eligible.
 */
export function isStoreDeliverable(
  store: Pick<Pharmacy, 'available' | 'orderEligible' | 'deliveryDistanceKm'>,
  deliveryRadiusKm?: number | null,
): boolean {
  if (store.orderEligible !== true || store.available !== true) return false;
  const distanceKm = store.deliveryDistanceKm;
  if (!finiteNumber(distanceKm) || distanceKm < 0) return false;
  return distanceKm <= resolveDeliveryRadiusKm(deliveryRadiusKm);
}

/** Human-readable blocker when a store cannot be used for delivery/checkout. */
export function storeDeliveryBlockReason(
  store: Pick<
    Pharmacy,
    | 'name'
    | 'available'
    | 'orderEligible'
    | 'deliveryDistanceKm'
    | 'deliveryUnavailableReason'
    | 'orderEligibilityReason'
  >,
  deliveryRadiusKm?: number | null,
): string | null {
  const radiusKm = resolveDeliveryRadiusKm(deliveryRadiusKm);
  if (store.orderEligible !== true) {
    return (
      store.orderEligibilityReason?.trim() ||
      'This pharmacy is not accepting orders right now.'
    );
  }
  if (isStoreDeliverable(store, radiusKm)) return null;
  if (store.available !== true) {
    return store.deliveryUnavailableReason?.trim() || 'Outside delivery area';
  }
  const distanceKm = store.deliveryDistanceKm;
  if (!finiteNumber(distanceKm) || distanceKm < 0) {
    return 'Outside delivery area: delivery distance could not be verified for this address.';
  }
  return `Outside delivery area: this address is ${distanceKm.toFixed(1)} km away, beyond the ${radiusKm} km delivery limit.`;
}

/** Build /catalog/stores query params from the selected delivery address only. */
export function storeQueryForAddress(
  address?: Partial<Address> | null,
): StoreAddressQuery {
  if (!address) return {};
  const latitude = address.latitude ?? address.lat ?? null;
  const longitude = address.longitude ?? address.lng ?? null;
  const hasPair =
    finiteNumber(latitude) &&
    finiteNumber(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;
  const query: StoreAddressQuery = {};
  const addressId = String(address.id ?? '').trim();
  if (addressId) query.addressId = addressId;
  if (hasPair) {
    query.lat = latitude;
    query.lng = longitude;
  }
  const city = String(address.city ?? '').trim();
  if (city) query.city = city;
  const country = String(address.country ?? '').trim();
  if (country) query.country = country;
  return query;
}

/**
 * Client-side guard for nearby delivery rows. Delivery requires a verified
 * finite distance within the configured platform radius; missing/invalid
 * distance fails closed.
 */
export function isNearbyStoreWithinDeliveryRadius(
  store: Pick<NearbyStoreOption, 'distanceKm'>,
  deliveryRadiusKm?: number | null,
): boolean {
  const distanceKm = store.distanceKm;
  if (!finiteNumber(distanceKm) || distanceKm < 0) return false;
  return distanceKm <= resolveDeliveryRadiusKm(deliveryRadiusKm);
}

/** Only in-range nearby pharmacies can provide delivery coverage for checkout. */
export function eligibleNearbyStores(
  stores: readonly NearbyStoreOption[],
  deliveryRadiusKm?: number | null,
): NearbyStoreOption[] {
  return stores.filter((store) =>
    isNearbyStoreWithinDeliveryRadius(store, deliveryRadiusKm),
  );
}

export type NearbyCoverageStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

/**
 * Delivery checkout requires a completed, current coverage check ("ready")
 * with at least one in-range pharmacy. Loading, error, unavailable, empty and
 * out-of-range results all fail closed.
 */
export function hasEligibleNearbyCoverage(
  status: NearbyCoverageStatus,
  stores: readonly NearbyStoreOption[],
  deliveryRadiusKm?: number | null,
): boolean {
  return (
    status === 'ready' &&
    stores.some((store) => isNearbyStoreWithinDeliveryRadius(store, deliveryRadiusKm))
  );
}

/**
 * Pick the active shopping store for the current address. Out-of-range or
 * otherwise undeliverable stores are never auto-selected; when no store can
 * deliver, no store is selected so checkout cannot silently use an old store.
 */
export function pickStoreForAddress(
  stores: readonly Pick<
    Pharmacy,
    'id' | 'available' | 'orderEligible' | 'deliveryDistanceKm'
  >[],
  options?: {
    currentId?: string | null;
    preferredId?: string | null;
    deliveryRadiusKm?: number | null;
  },
): string | null {
  const deliverable = stores.filter((store) =>
    isStoreDeliverable(store, options?.deliveryRadiusKm),
  );
  const deliverableIds = new Set(deliverable.map((store) => store.id));
  const currentId = String(options?.currentId ?? '').trim();
  if (currentId && deliverableIds.has(currentId)) return currentId;
  const preferredId = String(options?.preferredId ?? '').trim();
  if (preferredId && deliverableIds.has(preferredId)) return preferredId;
  return deliverable[0]?.id ?? null;
}

/** Stable key used to refresh eligibility when the selected address changes. */
export function addressRefreshKey(address?: Partial<Address> | null): string {
  if (!address) return '';
  const lat = address.latitude ?? address.lat ?? null;
  const lng = address.longitude ?? address.lng ?? null;
  return JSON.stringify([
    address.id ?? '',
    address.label ?? '',
    address.recipientName ?? '',
    address.houseNo ?? '',
    address.street ?? '',
    address.area ?? address.subCity ?? '',
    address.city ?? '',
    address.state ?? '',
    address.country ?? '',
    address.postalCode ?? '',
    address.landmark ?? '',
    address.deliveryInstructions ?? '',
    address.phone ?? '',
    address.line ?? '',
    finiteNumber(lat) ? lat : null,
    finiteNumber(lng) ? lng : null,
    Boolean(address.isDefault),
  ]);
}

/** Cache/runner key for store eligibility scoped to the selected address. */
export function catalogStoreCacheKey(
  storeId: string | null | undefined,
  address?: Partial<Address> | null,
): string {
  return `${catalogRefreshKey(storeId)}|${addressRefreshKey(address)}`;
}
