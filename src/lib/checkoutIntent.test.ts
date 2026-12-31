import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isCheckoutFlowActive,
  pendingCheckoutForSessionInvalidation,
} from './checkoutIntent';

const tabs = {
  name: 'Tabs',
  state: { index: 0, routes: [{ name: 'index' }, { name: 'cart' }] },
};

describe('checkout resume intent on session invalidation', () => {
  it('does not create pending checkout for unrelated authenticated screens', () => {
    const home = { index: 0, routes: [tabs] };
    assert.equal(isCheckoutFlowActive(home), false);
    assert.equal(
      pendingCheckoutForSessionInvalidation({ signedIn: true, state: home, storeId: 'store-1' }),
      null,
    );

    const profileAddresses = {
      index: 1,
      routes: [tabs, { name: 'Addresses' }],
    };
    assert.equal(isCheckoutFlowActive(profileAddresses), false);
    assert.equal(
      pendingCheckoutForSessionInvalidation({
        signedIn: true,
        state: profileAddresses,
        storeId: 'store-1',
      }),
      null,
    );

    const profileMap = {
      index: 2,
      routes: [tabs, { name: 'Addresses' }, { name: 'AddressMap' }],
    };
    assert.equal(isCheckoutFlowActive(profileMap), false);
  });

  it('preserves pending checkout when the active screen is Checkout', () => {
    const checkout = { index: 1, routes: [tabs, { name: 'Checkout' }] };
    assert.equal(isCheckoutFlowActive(checkout), true);
    assert.deepEqual(
      pendingCheckoutForSessionInvalidation({
        signedIn: true,
        state: checkout,
        storeId: 'store-1',
      }),
      { action: 'checkout', storeId: 'store-1' },
    );
  });

  it('preserves checkout resume for address-completion screens', () => {
    const addressesWithReturn = {
      index: 1,
      routes: [tabs, { name: 'Addresses', params: { returnTo: 'Checkout' } }],
    };
    assert.equal(isCheckoutFlowActive(addressesWithReturn), true);

    const addressesFromCheckout = {
      index: 2,
      routes: [tabs, { name: 'Checkout' }, { name: 'Addresses' }],
    };
    assert.equal(isCheckoutFlowActive(addressesFromCheckout), true);

    const mapFromCheckout = {
      index: 3,
      routes: [tabs, { name: 'Checkout' }, { name: 'Addresses' }, { name: 'AddressMap' }],
    };
    assert.equal(isCheckoutFlowActive(mapFromCheckout), true);
    assert.deepEqual(
      pendingCheckoutForSessionInvalidation({
        signedIn: true,
        state: mapFromCheckout,
        storeId: null,
      }),
      { action: 'checkout', storeId: null },
    );
  });

  it('does not create pending checkout when the customer was already signed out', () => {
    const checkout = { index: 1, routes: [tabs, { name: 'Checkout' }] };
    assert.equal(
      pendingCheckoutForSessionInvalidation({
        signedIn: false,
        state: checkout,
        storeId: 'store-1',
      }),
      null,
    );
  });

  it('handles missing navigation state without inventing a checkout intent', () => {
    assert.equal(isCheckoutFlowActive(undefined), false);
    assert.equal(isCheckoutFlowActive({ index: 0, routes: [] }), false);
  });
});
