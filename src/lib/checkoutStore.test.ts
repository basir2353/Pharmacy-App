import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  checkoutItemsFingerprint,
  remapCartToStoreCatalog,
  remapSelectedCartToStoreCatalog,
} from './checkoutStore';
import type { CartItem, Product } from '../types';

function product(partial: Partial<Product> & Pick<Product, 'id' | 'sku' | 'storeId'>): Product {
  return {
    name: partial.name || partial.sku,
    brand: 'Brand',
    price: 10,
    unitLabel: 'pack',
    packSize: '10',
    description: '',
    longDescription: '',
    category: 'General',
    inStock: partial.inStock ?? true,
    cardTone: 'mint',
    bottleTone: '#fff',
    ...partial,
  };
}

test('remapCartToStoreCatalog maps SKUs onto the selected store catalog', () => {
  const previousProducts = [
    product({ id: 'p-a1', sku: 'SKU-1', storeId: 'store-a', inStock: true }),
    product({ id: 'p-a2', sku: 'SKU-2', storeId: 'store-a', inStock: true }),
  ];
  const nextProducts = [
    product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b', inStock: true }),
    product({ id: 'p-b2', sku: 'SKU-2', storeId: 'store-b', inStock: false }),
  ];
  const cart: CartItem[] = [
    { productId: 'p-a1', quantity: 2 },
    { productId: 'p-a2', quantity: 1 },
  ];
  const { remapped, dropped } = remapCartToStoreCatalog(cart, previousProducts, nextProducts);
  assert.equal(dropped, 1);
  assert.deepEqual(remapped, [{ productId: 'p-b1', quantity: 2 }]);
  assert.ok(remapped.every((item) => nextProducts.some((row) => row.id === item.productId && row.storeId === 'store-b')));
});

test("remapCartToStoreCatalog preserves each line's selection flag", () => {
  const previousProducts = [product({ id: 'p-a1', sku: 'SKU-1', storeId: 'store-a' })];
  const nextProducts = [product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b' })];
  const cart: CartItem[] = [{ productId: 'p-a1', quantity: 2, selected: false }];
  const { remapped, dropped } = remapCartToStoreCatalog(cart, previousProducts, nextProducts);
  assert.equal(dropped, 0);
  assert.deepEqual(remapped, [{ productId: 'p-b1', quantity: 2, selected: false }]);
});

test('remapSelectedCartToStoreCatalog remaps checked lines and leaves unchecked lines untouched', () => {
  const previousProducts = [
    product({ id: 'p-a1', sku: 'SKU-1', storeId: 'store-a' }),
    product({ id: 'p-a2', sku: 'SKU-2', storeId: 'store-a' }),
    product({ id: 'p-a3', sku: 'SKU-3', storeId: 'store-a' }),
  ];
  const nextProducts = [
    product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b', inStock: true }),
    product({ id: 'p-b2', sku: 'SKU-2', storeId: 'store-b', inStock: false }),
    product({ id: 'p-b3', sku: 'SKU-3', storeId: 'store-b', inStock: true }),
  ];
  const cart: CartItem[] = [
    { productId: 'p-a1', quantity: 2, selected: true },
    { productId: 'p-a2', quantity: 1, selected: false },
    { productId: 'p-a3', quantity: 1, selected: true },
  ];
  const result = remapSelectedCartToStoreCatalog(cart, previousProducts, nextProducts);
  assert.equal(result.dropped, 0);
  assert.deepEqual(result.remapped, [
    { productId: 'p-b1', quantity: 2, selected: true },
    { productId: 'p-b3', quantity: 1, selected: true },
  ]);
  // The unchecked line keeps its original product id and selection flag.
  assert.deepEqual(result.cart, [
    { productId: 'p-b1', quantity: 2, selected: true },
    { productId: 'p-a2', quantity: 1, selected: false },
    { productId: 'p-b3', quantity: 1, selected: true },
  ]);
});

test('remapSelectedCartToStoreCatalog never drops an unchecked unavailable line', () => {
  const previousProducts = [
    product({ id: 'p-a1', sku: 'SKU-1', storeId: 'store-a' }),
    product({ id: 'p-a2', sku: 'SKU-2', storeId: 'store-a' }),
  ];
  const nextProducts = [
    product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b', inStock: false }),
    product({ id: 'p-b2', sku: 'SKU-2', storeId: 'store-b', inStock: true }),
  ];
  const cart: CartItem[] = [
    { productId: 'p-a1', quantity: 1, selected: false },
    { productId: 'p-a2', quantity: 3 },
  ];
  const result = remapSelectedCartToStoreCatalog(cart, previousProducts, nextProducts);
  assert.equal(result.dropped, 0);
  assert.deepEqual(result.remapped, [{ productId: 'p-b2', quantity: 3 }]);
  assert.deepEqual(result.cart, [
    { productId: 'p-a1', quantity: 1, selected: false },
    { productId: 'p-b2', quantity: 3 },
  ]);
});

test('remapSelectedCartToStoreCatalog counts only dropped checked lines', () => {
  const previousProducts = [
    product({ id: 'p-a1', sku: 'SKU-1', storeId: 'store-a' }),
    product({ id: 'p-a2', sku: 'SKU-2', storeId: 'store-a' }),
  ];
  const nextProducts = [
    product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b', inStock: false }),
    product({ id: 'p-b2', sku: 'SKU-2', storeId: 'store-b', inStock: false }),
  ];
  const cart: CartItem[] = [
    { productId: 'p-a1', quantity: 1, selected: true },
    { productId: 'p-a2', quantity: 1, selected: false },
  ];
  const result = remapSelectedCartToStoreCatalog(cart, previousProducts, nextProducts);
  assert.equal(result.dropped, 1);
  assert.deepEqual(result.remapped, []);
  assert.deepEqual(result.cart, [{ productId: 'p-a2', quantity: 1, selected: false }]);
});

test('remapSelectedCartToStoreCatalog never merges a checked line into an unchecked line', () => {
  const previousProducts = [
    product({ id: 'p-a1', sku: 'SKU-1', storeId: 'store-a' }),
    product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b' }),
  ];
  const nextProducts = [product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b' })];
  const cart: CartItem[] = [
    { productId: 'p-a1', quantity: 2, selected: true },
    { productId: 'p-b1', quantity: 3, selected: false },
  ];
  const result = remapSelectedCartToStoreCatalog(cart, previousProducts, nextProducts);
  assert.equal(result.dropped, 0);
  // The checked line stays on its original product so it cannot share a
  // product id with the unchecked line (no duplicate keys, no lost quantity).
  assert.deepEqual(result.remapped, [{ productId: 'p-a1', quantity: 2, selected: true }]);
  assert.deepEqual(result.cart, [
    { productId: 'p-a1', quantity: 2, selected: true },
    { productId: 'p-b1', quantity: 3, selected: false },
  ]);
});

test('remapSelectedCartToStoreCatalog merges checked lines that resolve to the same target product', () => {
  const previousProducts = [
    product({ id: 'p-a1', sku: 'SKU-1', storeId: 'store-a' }),
    product({ id: 'p-a2', sku: 'SKU-1', storeId: 'store-a' }),
  ];
  const nextProducts = [product({ id: 'p-b1', sku: 'SKU-1', storeId: 'store-b' })];
  const cart: CartItem[] = [
    { productId: 'p-a1', quantity: 2, selected: true },
    { productId: 'p-a2', quantity: 3 },
  ];
  const result = remapSelectedCartToStoreCatalog(cart, previousProducts, nextProducts);
  assert.equal(result.dropped, 0);
  assert.deepEqual(result.remapped, [{ productId: 'p-b1', quantity: 5, selected: true }]);
  assert.deepEqual(result.cart, [{ productId: 'p-b1', quantity: 5, selected: true }]);
});

test('checkoutItemsFingerprint is stable regardless of item order', () => {
  const a = checkoutItemsFingerprint([
    { productId: 'b', quantity: 1 },
    { productId: 'a', quantity: 2 },
  ]);
  const b = checkoutItemsFingerprint([
    { productId: 'a', quantity: 2 },
    { productId: 'b', quantity: 1 },
  ]);
  assert.equal(a, b);
});
