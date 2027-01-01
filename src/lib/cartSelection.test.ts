import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  applyCheckoutResultToCart,
  cartSkuRequirementsSignature,
  computeSelectedCartTotals,
  getCartSelectionSummary,
  getSelectedCartItems,
  getSelectedCartSkuRequirements,
  isCartItemSelected,
  removePurchasedCartItems,
  setAllCartItemsSelected,
  setCartItemSelected,
  toSelectedCheckoutItems,
  toggleCartItemSelection,
} from './cartSelection';
import type { CartItem } from '../types';

const cart: CartItem[] = [
  { productId: 'p-a', quantity: 1 },
  { productId: 'p-b', quantity: 2 },
  { productId: 'p-c', quantity: 1 },
];

const prices: Record<string, number> = {
  'p-a': 100,
  'p-b': 50,
  'p-c': 20,
};

describe('selective cart checkout', () => {
  it('defaults all items to selected', () => {
    const summary = getCartSelectionSummary(cart);
    assert.equal(summary.allSelected, true);
    assert.equal(summary.noneSelected, false);
    assert.equal(summary.someSelected, false);
    assert.equal(summary.selectedLines, 3);
    assert.equal(summary.selectedQuantity, 4);
    assert.equal(summary.totalQuantity, 4);
    assert.deepEqual(toSelectedCheckoutItems(cart), [
      { productId: 'p-a', quantity: 1 },
      { productId: 'p-b', quantity: 2 },
      { productId: 'p-c', quantity: 1 },
    ]);
  });

  it('single-item selection checks out only that item', () => {
    const oneSelected = toggleCartItemSelection(
      toggleCartItemSelection(cart, 'p-b'),
      'p-c',
    );
    const summary = getCartSelectionSummary(oneSelected);
    assert.equal(summary.allSelected, false);
    assert.equal(summary.noneSelected, false);
    assert.equal(summary.someSelected, true);
    assert.equal(summary.selectedLines, 1);
    assert.equal(summary.selectedQuantity, 1);
    assert.deepEqual(getSelectedCartItems(oneSelected), [
      { productId: 'p-a', quantity: 1 },
    ]);
    assert.deepEqual(toSelectedCheckoutItems(oneSelected), [
      { productId: 'p-a', quantity: 1 },
    ]);
  });

  it('multiple-item selection checks out only the selected items', () => {
    const multipleSelected = toggleCartItemSelection(cart, 'p-c');
    const summary = getCartSelectionSummary(multipleSelected);
    assert.equal(summary.selectedLines, 2);
    assert.equal(summary.selectedQuantity, 3);
    assert.deepEqual(toSelectedCheckoutItems(multipleSelected), [
      { productId: 'p-a', quantity: 1 },
      { productId: 'p-b', quantity: 2 },
    ]);
  });

  it('select all selects every item and deselect all clears the selection', () => {
    const partial = toggleCartItemSelection(cart, 'p-b');
    const all = setAllCartItemsSelected(partial, true);
    assert.equal(getCartSelectionSummary(all).allSelected, true);
    assert.deepEqual(toSelectedCheckoutItems(all), [
      { productId: 'p-a', quantity: 1 },
      { productId: 'p-b', quantity: 2 },
      { productId: 'p-c', quantity: 1 },
    ]);

    const none = setAllCartItemsSelected(all, false);
    const summary = getCartSelectionSummary(none);
    assert.equal(summary.noneSelected, true);
    assert.equal(summary.selectedLines, 0);
    assert.equal(summary.selectedQuantity, 0);
    assert.deepEqual(getSelectedCartItems(none), []);
    assert.deepEqual(toSelectedCheckoutItems(none), []);
  });

  it('after successful checkout removes only purchased items and keeps unselected items and selection state', () => {
    const oneSelected = toggleCartItemSelection(
      toggleCartItemSelection(cart, 'p-b'),
      'p-c',
    );
    const selectedBefore = getSelectedCartItems(oneSelected);
    const remaining = applyCheckoutResultToCart({
      cart: oneSelected,
      purchasedItems: selectedBefore,
      succeeded: true,
    });
    assert.deepEqual(remaining, [
      { productId: 'p-b', quantity: 2, selected: false },
      { productId: 'p-c', quantity: 1, selected: false },
    ]);
    // Purchased item is gone, unselected items are untouched.
    assert.equal(remaining.some((item) => item.productId === 'p-a'), false);
    assert.equal(remaining.length, 2);
    assert.equal(remaining.filter((item) => item.selected === false).length, 2);
  });

  it('after successful multi-item checkout keeps all unselected items', () => {
    const multipleSelected = toggleCartItemSelection(cart, 'p-c');
    const remaining = applyCheckoutResultToCart({
      cart: multipleSelected,
      purchasedItems: toSelectedCheckoutItems(multipleSelected),
      succeeded: true,
    });
    assert.deepEqual(remaining, [{ productId: 'p-c', quantity: 1, selected: false }]);
  });

  it('failed checkout preserves every cart item and its selection state', () => {
    const partial = toggleCartItemSelection(cart, 'p-b');
    const before = JSON.parse(JSON.stringify(partial));
    const after = applyCheckoutResultToCart({
      cart: partial,
      purchasedItems: getSelectedCartItems(partial),
      succeeded: false,
    });
    assert.deepEqual(after, before);
    assert.equal(after.length, 3);
    assert.equal(getCartSelectionSummary(after).selectedLines, 2);
    assert.equal(after.find((item) => item.productId === 'p-b')?.selected, false);
  });

  it('totals count only selected items', () => {
    const oneSelected = toggleCartItemSelection(
      toggleCartItemSelection(cart, 'p-b'),
      'p-c',
    );
    const totals = computeSelectedCartTotals({
      cart: oneSelected,
      priceOf: (productId) => prices[productId],
    });
    assert.equal(totals.subtotal, 100);
    assert.equal(totals.discount, 0);
    assert.equal(totals.total, 100);
    assert.equal(totals.selectedLines, 1);
    assert.equal(totals.selectedQuantity, 1);
  });

  it('multiple selected items total correctly and use the backend quote when available', () => {
    const multipleSelected = toggleCartItemSelection(cart, 'p-c');
    const unquoted = computeSelectedCartTotals({
      cart: multipleSelected,
      priceOf: (productId) => prices[productId],
      activePromoDiscount: 10,
    });
    // p-a (100) + p-b (50 * 2 = 100) = 200, minus promo 10.
    assert.equal(unquoted.subtotal, 200);
    assert.equal(unquoted.discount, 10);
    assert.equal(unquoted.total, 190);

    const quoted = computeSelectedCartTotals({
      cart: multipleSelected,
      priceOf: (productId) => prices[productId],
      activePromoDiscount: 10,
      quote: { discount: 15, total: 235 },
    });
    assert.equal(quoted.subtotal, 200);
    assert.equal(quoted.discount, 15);
    assert.equal(quoted.total, 235);
  });

  it('treats legacy cart lines without a selected flag as selected and keeps explicit flags', () => {
    const legacy = [{ productId: 'p-a', quantity: 2 }];
    const flagged: CartItem[] = [
      { productId: 'p-a', quantity: 2, selected: true },
      { productId: 'p-b', quantity: 1, selected: false },
    ];
    assert.equal(isCartItemSelected(legacy[0]), true);
    assert.equal(getCartSelectionSummary(legacy).selectedLines, 1);
    assert.equal(getCartSelectionSummary(legacy).allSelected, true);
    assert.equal(getCartSelectionSummary(flagged).selectedLines, 1);
    assert.equal(getCartSelectionSummary(flagged).selectedQuantity, 2);
    assert.equal(getCartSelectionSummary(flagged).totalQuantity, 3);
    assert.deepEqual(setCartItemSelected(flagged, 'p-b', true), [
      { productId: 'p-a', quantity: 2, selected: true },
      { productId: 'p-b', quantity: 1, selected: true },
    ]);
  });

  it('builds selected-only SKU requirements for delivery coverage and nearby availability', () => {
    const selected = toggleCartItemSelection(cart, 'p-b');
    const skus = { 'p-a': 'SKU-A', 'p-b': 'SKU-B', 'p-c': 'SKU-C' };
    const requirements = getSelectedCartSkuRequirements(selected, (id) => skus[id]);
    assert.deepEqual(requirements, [
      { sku: 'SKU-A', quantity: 1 },
      { sku: 'SKU-C', quantity: 1 },
    ]);
    assert.equal(cartSkuRequirementsSignature(requirements), 'SKU-A:1|SKU-C:1');
    assert.notEqual(
      cartSkuRequirementsSignature(requirements),
      cartSkuRequirementsSignature(getSelectedCartSkuRequirements(cart, (id) => skus[id])),
    );
  });

  it('removes purchased lines by product id without touching unselected or duplicate-safe lines', () => {
    const oneSelected = toggleCartItemSelection(cart, 'p-c');
    const remaining = removePurchasedCartItems(oneSelected, [{ productId: 'p-a' }]);
    assert.deepEqual(remaining, [
      { productId: 'p-b', quantity: 2 },
      { productId: 'p-c', quantity: 1, selected: false },
    ]);
    // Removing an id not in the cart changes nothing.
    assert.deepEqual(removePurchasedCartItems(oneSelected, [{ productId: 'missing' }]), oneSelected);
  });

  it('select-all purchase leaves no cart lines behind', () => {
    const all = setAllCartItemsSelected(cart, true);
    const remaining = applyCheckoutResultToCart({
      cart: all,
      purchasedItems: toSelectedCheckoutItems(all),
      succeeded: true,
    });
    assert.deepEqual(remaining, []);
  });

  it('select-all totals include all items and deselect-all totals are zero', () => {
    const all = computeSelectedCartTotals({
      cart,
      priceOf: (productId) => prices[productId],
    });
    // 100 + (50 * 2) + 20 = 220
    assert.equal(all.subtotal, 220);
    assert.equal(all.total, 220);

    const none = computeSelectedCartTotals({
      cart: setAllCartItemsSelected(cart, false),
      priceOf: (productId) => prices[productId],
      activePromoDiscount: 25,
      quote: { discount: 25, total: 1 },
    });
    assert.equal(none.subtotal, 0);
    assert.equal(none.discount, 0);
    assert.equal(none.total, 0);
    assert.equal(none.selectedLines, 0);
    assert.equal(none.selectedQuantity, 0);
  });
});
