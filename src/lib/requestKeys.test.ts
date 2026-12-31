import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildNearbyRequestKey,
  cartItemsSignature,
  catalogRefreshKey,
  resolveCartQuoteState,
} from './requestKeys';

describe('cart quote helpers', () => {
  it('builds an order-sensitive cart signature', () => {
    assert.equal(
      cartItemsSignature([
        { productId: 'p1', quantity: 2 },
        { productId: 'p2', quantity: 1 },
      ]),
      'p1:2|p2:1',
    );
    assert.notEqual(
      cartItemsSignature([{ productId: 'p1', quantity: 2 }]),
      cartItemsSignature([{ productId: 'p1', quantity: 3 }]),
    );
  });

  it('reports missing products and prescription needs like the checkout planner', () => {
    const products: Record<string, { storeId?: string; rxRequired?: boolean }> = {
      p1: { storeId: 's1', rxRequired: false },
      p2: { storeId: 's2', rxRequired: true },
      p3: {},
    };
    const state = resolveCartQuoteState(
      [
        { productId: 'p1', quantity: 1 },
        { productId: 'p2', quantity: 1 },
        { productId: 'p3', quantity: 1 },
        { productId: 'p4', quantity: 1 },
      ],
      (id) => products[id],
    );
    assert.deepEqual(state.missingProductIds, ['p3', 'p4']);
    assert.equal(state.needsPrescription, true);
  });

  it('marks lines without a store as unresolved', () => {
    const state = resolveCartQuoteState([{ productId: 'p1', quantity: 1 }], () => ({
      storeId: '',
      rxRequired: true,
    }));
    assert.deepEqual(state.missingProductIds, ['p1']);
    assert.equal(state.needsPrescription, false);
  });
});

describe('catalogRefreshKey', () => {
  it('separates store catalogs and the unscoped catalog', () => {
    assert.equal(catalogRefreshKey('s1'), 'catalog:s1');
    assert.equal(catalogRefreshKey(null), 'catalog:all');
    assert.equal(catalogRefreshKey(''), 'catalog:all');
  });
});

describe('buildNearbyRequestKey', () => {
  const base = {
    address: {
      id: 'a1',
      line: 'House 1, Karachi',
      lat: 24.86,
      lng: 67.0,
      city: 'Karachi',
    },
    deliveryType: 'express',
    skus: [{ sku: 'SKU-1', quantity: 2 }],
  };

  it('is stable across equivalent address objects and differs when inputs change', () => {
    const key = buildNearbyRequestKey(base);
    assert.equal(buildNearbyRequestKey({ ...base, address: { ...base.address } }), key);
    assert.notEqual(
      buildNearbyRequestKey({ ...base, skus: [{ sku: 'SKU-1', quantity: 3 }] }),
      key,
    );
    assert.notEqual(buildNearbyRequestKey({ ...base, deliveryType: 'standard' }), key);
    assert.notEqual(
      buildNearbyRequestKey({ ...base, address: { ...base.address, lat: 24.87 } }),
      key,
    );
    assert.notEqual(
      buildNearbyRequestKey({ ...base, address: { ...base.address, state: 'Sindh' } }),
      key,
    );
    assert.notEqual(
      buildNearbyRequestKey({ ...base, address: { ...base.address, country: 'Pakistan' } }),
      key,
    );
    assert.notEqual(
      buildNearbyRequestKey({ ...base, address: { ...base.address, phone: '03001234567' } }),
      key,
    );
  });

  it('supports latitude/longitude aliases and subCity/area fallback', () => {
    const alias = buildNearbyRequestKey({
      deliveryType: 'express',
      address: {
        id: 'a1',
        line: 'House 1, Karachi',
        latitude: 24.86,
        longitude: 67.0,
        city: 'Karachi',
        area: 'Clifton',
      },
      skus: [{ sku: 'SKU-1', quantity: 2 }],
    });
    const canonical = buildNearbyRequestKey({
      deliveryType: 'express',
      address: {
        id: 'a1',
        line: 'House 1, Karachi',
        lat: 24.86,
        lng: 67.0,
        city: 'Karachi',
        subCity: 'Clifton',
      },
      skus: [{ sku: 'SKU-1', quantity: 2 }],
    });
    assert.equal(alias, canonical);
  });
});
