import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Address, NearbyStoreOption } from '../types';
import {
  DEFAULT_DELIVERY_RADIUS_KM,
  addressRefreshKey,
  catalogStoreCacheKey,
  eligibleNearbyStores,
  hasEligibleNearbyCoverage,
  isNearbyStoreWithinDeliveryRadius,
  isStoreDeliverable,
  mapCatalogStore,
  pickStoreForAddress,
  resolveDeliveryRadiusKm,
  storeDeliveryBlockReason,
  storeQueryForAddress,
  type CatalogStorePayload,
} from './storeDelivery';

function payload(overrides: Partial<CatalogStorePayload> = {}): CatalogStorePayload {
  return {
    id: 'store-1',
    name: 'HERA Pharmacy',
    address: 'Main Road',
    area: 'F-10',
    city: 'Islamabad',
    country: 'Pakistan',
    deliveryDistanceKm: 5,
    available: true,
    orderEligible: true,
    ...overrides,
  };
}

const islamabadAddress: Address = {
  id: 'addr-isb',
  label: 'Home',
  line: 'House 12, Street 5, F-10, Islamabad',
  street: 'Street 5',
  area: 'F-10',
  subCity: 'F-10',
  city: 'Islamabad',
  state: 'Islamabad Capital Territory',
  country: 'Pakistan',
  latitude: 33.6844,
  longitude: 73.0479,
};

const lahoreAddress: Address = {
  id: 'addr-lhr',
  label: 'Work',
  line: 'House 8, MM Alam Road, Gulberg III, Lahore',
  street: 'MM Alam Road',
  area: 'Gulberg III',
  subCity: 'Gulberg III',
  city: 'Lahore Cantt',
  state: 'Punjab',
  country: 'Pakistan',
  latitude: 31.5204,
  longitude: 74.3587,
};

describe('mapCatalogStore', () => {
  it('keeps delivery eligibility fields, Area, coordinates, and distance labels', () => {
    const mapped = mapCatalogStore(
      payload({
        deliveryDistanceKm: 12.34,
        deliveryUnavailableReason: 'Outside delivery area',
        mapLat: 33.6844,
        mapLng: 73.0479,
        orderEligibilityReason: 'Open for orders',
      }),
    );
    assert.equal(mapped.area, 'F-10');
    assert.equal(mapped.city, 'Islamabad');
    assert.equal(mapped.deliveryDistanceKm, 12.34);
    assert.equal(mapped.distance, '12.3 km');
    assert.equal(mapped.available, true);
    assert.equal(mapped.orderEligible, true);
    assert.equal(mapped.deliveryUnavailableReason, 'Outside delivery area');
    assert.equal(mapped.mapLat, 33.6844);
    assert.equal(mapped.mapLng, 73.0479);
  });

  it('ignores legacy per-store city lists and distance overrides', () => {
    const mapped = mapCatalogStore({
      ...payload({ deliveryDistanceKm: 50 }),
      deliveryCities: ['Islamabad'],
      maxDeliveryDistanceKm: 10,
    } as CatalogStorePayload);
    assert.equal('deliveryCities' in mapped, false);
    assert.equal('maxDeliveryDistanceKm' in mapped, false);
    assert.equal(isStoreDeliverable(mapped), true);
  });

  it('fails closed when eligibility flags are omitted from a partial payload', () => {
    const mapped = mapCatalogStore({
      id: 'store-partial',
      name: 'Partial Store',
      address: '',
      deliveryDistanceKm: 3,
    });
    assert.equal(mapped.available, false);
    assert.equal(mapped.orderEligible, false);
    assert.equal(isStoreDeliverable(mapped), false);
    assert.ok(storeDeliveryBlockReason(mapped));
  });
});

describe('platform delivery radius', () => {
  it('uses 1825 km as the single central fallback for missing or invalid config', () => {
    assert.equal(DEFAULT_DELIVERY_RADIUS_KM, 1825);
    assert.equal(resolveDeliveryRadiusKm(undefined), 1825);
    assert.equal(resolveDeliveryRadiusKm(null), 1825);
    assert.equal(resolveDeliveryRadiusKm(0), 1825);
    assert.equal(resolveDeliveryRadiusKm(-5), 1825);
    assert.equal(resolveDeliveryRadiusKm(Number.NaN), 1825);
    assert.equal(resolveDeliveryRadiusKm(Number.POSITIVE_INFINITY), 1825);
    assert.equal(resolveDeliveryRadiusKm(1825.01), 1825);
    assert.equal(resolveDeliveryRadiusKm(2000), 1825);
  });

  it('uses the configured Admin radius when valid', () => {
    assert.equal(resolveDeliveryRadiusKm(1825), 1825);
    assert.equal(resolveDeliveryRadiusKm(100), 100);
    assert.equal(resolveDeliveryRadiusKm(12.5), 12.5);
    assert.equal(resolveDeliveryRadiusKm(1), 1);
  });

  it('allows within and exactly the default radius, and rejects beyond it', () => {
    const within = mapCatalogStore(payload({ deliveryDistanceKm: 1824.9 }));
    const exactly = mapCatalogStore(payload({ deliveryDistanceKm: 1825 }));
    const beyond = mapCatalogStore(payload({ deliveryDistanceKm: 1825.01 }));
    assert.equal(isStoreDeliverable(within), true);
    assert.equal(isStoreDeliverable(exactly), true);
    assert.equal(isStoreDeliverable(beyond), false);
    assert.equal(storeDeliveryBlockReason(exactly), null);
    assert.match(
      storeDeliveryBlockReason(beyond) ?? '',
      /Outside delivery area:.*beyond the 1825 km delivery limit/,
    );
  });

  it('honors a lowered platform radius and rejects beyond it', () => {
    const atLimit = mapCatalogStore(payload({ deliveryDistanceKm: 10 }));
    const overLimit = mapCatalogStore(payload({ deliveryDistanceKm: 10.01 }));
    assert.equal(isStoreDeliverable(atLimit, 10), true);
    assert.equal(isStoreDeliverable(overLimit, 10), false);
    assert.equal(storeDeliveryBlockReason(atLimit, 10), null);
    assert.match(
      storeDeliveryBlockReason(overLimit, 10) ?? '',
      /beyond the 10 km delivery limit/,
    );
    assert.equal(isStoreDeliverable(mapCatalogStore(payload({ deliveryDistanceKm: 50 })), 10), false);
  });

  it('fails closed when the backend marks the store unavailable even within range', () => {
    const exactly = mapCatalogStore(payload({ deliveryDistanceKm: 1825, available: false }));
    assert.equal(isStoreDeliverable(exactly), false);
    assert.equal(storeDeliveryBlockReason(exactly), 'Outside delivery area');
  });

  it('does not restrict by customer or store city text', () => {
    const crossCity = mapCatalogStore(
      payload({
        city: 'Lahore Cantt',
        deliveryDistanceKm: 12,
        available: true,
        orderEligible: true,
      }),
    );
    assert.equal(isStoreDeliverable(crossCity, 50), true);
    assert.equal(storeDeliveryBlockReason(crossCity, 50), null);
  });

  it('fails closed for missing/invalid customer coordinates (no verified distance)', () => {
    const mapped = mapCatalogStore(
      payload({
        available: false,
        deliveryDistanceKm: null,
        deliveryUnavailableReason:
          'Confirm the map pin on your address. Delivery distance could not be verified.',
      }),
    );
    assert.equal(isStoreDeliverable(mapped), false);
    assert.match(storeDeliveryBlockReason(mapped) ?? '', /map pin|delivery distance/i);
  });

  it('fails closed for missing/invalid pharmacy coordinates', () => {
    const mapped = mapCatalogStore(
      payload({
        available: false,
        deliveryDistanceKm: null,
        deliveryUnavailableReason:
          'Store delivery coordinates are missing or invalid. Delivery is unavailable.',
      }),
    );
    assert.equal(isStoreDeliverable(mapped), false);
    assert.match(storeDeliveryBlockReason(mapped) ?? '', /coordinates are missing or invalid/i);
  });

  it('fails closed when distance is negative, non-finite, or missing', () => {
    for (const distance of [null, undefined, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const mapped = mapCatalogStore(
        payload({
          deliveryDistanceKm: distance as number | null | undefined,
          available: true,
        }),
      );
      assert.equal(isStoreDeliverable(mapped), false);
      assert.ok(storeDeliveryBlockReason(mapped));
    }
  });

  it('rejects a store that is not accepting orders even when it is nearby', () => {
    const closed = mapCatalogStore(
      payload({ deliveryDistanceKm: 2, orderEligible: false, orderEligibilityReason: 'Closed now' }),
    );
    assert.equal(isStoreDeliverable(closed), false);
    assert.equal(storeDeliveryBlockReason(closed), 'Closed now');
  });
});

describe('nearby pharmacy delivery coverage', () => {
  function nearby(distanceKm: number | null | undefined): NearbyStoreOption {
    return {
      id: `store-${String(distanceKm)}`,
      name: 'Nearby Pharmacy',
      address: 'Main Road',
      distanceKm,
      deliveryFee: 100,
      etaMinutes: 20,
      canFulfillAll: true,
      availability: [],
    };
  }

  it('accepts nearby distances up to and including the default radius', () => {
    assert.equal(isNearbyStoreWithinDeliveryRadius(nearby(0)), true);
    assert.equal(isNearbyStoreWithinDeliveryRadius(nearby(1824.9)), true);
    assert.equal(isNearbyStoreWithinDeliveryRadius(nearby(1825)), true);
  });

  it('rejects nearby rows beyond the radius or with missing/invalid distance', () => {
    for (const distance of [
      1825.01,
      2000,
      null,
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -1,
    ]) {
      assert.equal(
        isNearbyStoreWithinDeliveryRadius(nearby(distance as number | null | undefined)),
        false,
      );
    }
  });

  it('honors a lowered configured radius for nearby rows', () => {
    assert.equal(isNearbyStoreWithinDeliveryRadius(nearby(10), 10), true);
    assert.equal(isNearbyStoreWithinDeliveryRadius(nearby(10.01), 10), false);
    assert.equal(isNearbyStoreWithinDeliveryRadius(nearby(50), 10), false);
    assert.equal(isNearbyStoreWithinDeliveryRadius(nearby(5), 0), true);
  });

  it('keeps only eligible in-range pharmacies when deciding delivery coverage', () => {
    const stores = [
      nearby(1824.9),
      nearby(1825),
      nearby(1825.01),
      nearby(null),
      nearby(-3),
    ];
    const eligible = eligibleNearbyStores(stores);
    assert.deepEqual(
      eligible.map((store) => store.distanceKm),
      [1824.9, 1825],
    );
    assert.deepEqual(eligibleNearbyStores([]), []);
    assert.deepEqual(
      eligibleNearbyStores([nearby(5), nearby(12), nearby(50)], 10).map((store) => store.distanceKm),
      [5],
    );
  });

  it('allows delivery coverage only when the check is ready and an eligible pharmacy exists', () => {
    assert.equal(hasEligibleNearbyCoverage('ready', [nearby(1825)]), true);
    for (const status of ['idle', 'loading', 'unavailable', 'error'] as const) {
      assert.equal(hasEligibleNearbyCoverage(status, [nearby(5)]), false);
    }
    assert.equal(hasEligibleNearbyCoverage('ready', []), false);
    assert.equal(hasEligibleNearbyCoverage('ready', [nearby(1825.01)]), false);
    assert.equal(hasEligibleNearbyCoverage('ready', [nearby(null)]), false);
    assert.equal(hasEligibleNearbyCoverage('ready', [nearby(5)], 10), true);
    assert.equal(hasEligibleNearbyCoverage('ready', [nearby(12)], 10), false);
  });
});

describe('storeQueryForAddress', () => {
  it('passes the selected address id, valid coordinates, city and country', () => {
    assert.deepEqual(storeQueryForAddress(islamabadAddress), {
      addressId: 'addr-isb',
      lat: 33.6844,
      lng: 73.0479,
      city: 'Islamabad',
      country: 'Pakistan',
    });
  });

  it('never invents coordinates when the address has no valid pair', () => {
    const noCoords = storeQueryForAddress({
      id: 'addr-no-pin',
      label: 'Home',
      line: 'F-10, Islamabad',
      city: 'Islamabad',
      country: 'Pakistan',
    });
    assert.deepEqual(noCoords, {
      addressId: 'addr-no-pin',
      city: 'Islamabad',
      country: 'Pakistan',
    });
    assert.equal('lat' in noCoords, false);
    assert.equal('lng' in noCoords, false);

    const invalid = storeQueryForAddress({
      id: 'addr-bad-pin',
      label: 'Home',
      line: 'Somewhere',
      latitude: 200,
      longitude: 73,
    });
    assert.equal('lat' in invalid, false);
    assert.equal('lng' in invalid, false);
  });

  it('returns an empty query when there is no selected address', () => {
    assert.deepEqual(storeQueryForAddress(null), {});
    assert.deepEqual(storeQueryForAddress(undefined), {});
  });
});

describe('address change refreshes store eligibility and selection', () => {
  const islamabadStores = [
    mapCatalogStore(
      payload({
        id: 'isb-store',
        city: 'Islamabad',
        deliveryDistanceKm: 6,
        available: true,
      }),
    ),
    mapCatalogStore(
      payload({
        id: 'lhr-store',
        city: 'Lahore Cantt',
        deliveryDistanceKm: 2000,
        available: false,
        deliveryUnavailableReason: 'Outside delivery area: beyond 1825 km',
      }),
    ),
  ];

  const lahoreStores = [
    mapCatalogStore(
      payload({
        id: 'isb-store',
        city: 'Islamabad',
        deliveryDistanceKm: 2000,
        available: false,
        deliveryUnavailableReason: 'Outside delivery area: beyond 1825 km',
      }),
    ),
    mapCatalogStore(
      payload({
        id: 'lhr-store',
        city: 'Lahore Cantt',
        deliveryDistanceKm: 8,
        available: true,
      }),
    ),
  ];

  it('changes the refresh/cache key when the selected address or its pin changes', () => {
    assert.equal(addressRefreshKey(islamabadAddress), addressRefreshKey({ ...islamabadAddress }));
    assert.equal(
      addressRefreshKey({
        ...islamabadAddress,
        lat: islamabadAddress.latitude,
        lng: islamabadAddress.longitude,
        subCity: islamabadAddress.area,
      }),
      addressRefreshKey(islamabadAddress),
    );
    assert.notEqual(addressRefreshKey(islamabadAddress), addressRefreshKey(lahoreAddress));
    assert.notEqual(
      addressRefreshKey(islamabadAddress),
      addressRefreshKey({ ...islamabadAddress, latitude: 33.7, longitude: 73.06 }),
    );
    assert.notEqual(
      catalogStoreCacheKey('lhr-store', islamabadAddress),
      catalogStoreCacheKey('lhr-store', lahoreAddress),
    );
  });

  it('selects a deliverable store for the new address and drops the now out-of-range selection', () => {
    assert.equal(
      pickStoreForAddress(islamabadStores, { currentId: 'lhr-store', preferredId: 'lhr-store' }),
      'isb-store',
    );
    assert.equal(
      pickStoreForAddress(lahoreStores, { currentId: 'isb-store', preferredId: 'isb-store' }),
      'lhr-store',
    );
    assert.equal(
      pickStoreForAddress(lahoreStores, { currentId: 'isb-store' }),
      'lhr-store',
    );
  });

  it('keeps a still-deliverable current store and clears selection when none are deliverable', () => {
    assert.equal(
      pickStoreForAddress(islamabadStores, { currentId: 'isb-store', preferredId: 'lhr-store' }),
      'isb-store',
    );
    const noneDeliverable = lahoreStores.map((store) =>
      mapCatalogStore(
        payload({
          id: store.id,
          deliveryDistanceKm: 2000,
          available: true,
          deliveryUnavailableReason: null,
        }),
      ),
    );
    assert.equal(
      pickStoreForAddress(noneDeliverable, { currentId: 'lhr-store', preferredId: 'lhr-store' }),
      null,
    );
  });

  it('applies the configured platform radius when selecting a store', () => {
    const stores = [
      mapCatalogStore(payload({ id: 'within', deliveryDistanceKm: 9.5 })),
      mapCatalogStore(payload({ id: 'beyond', deliveryDistanceKm: 10.5 })),
    ];
    assert.equal(
      pickStoreForAddress(stores, { preferredId: 'beyond', deliveryRadiusKm: 10 }),
      'within',
    );
    assert.equal(
      pickStoreForAddress(
        [mapCatalogStore(payload({ id: 'beyond', deliveryDistanceKm: 10.5 }))],
        { currentId: 'beyond', deliveryRadiusKm: 10 },
      ),
      null,
    );
  });
});
