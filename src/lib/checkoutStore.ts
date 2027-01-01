import type { CartItem, Product } from '../types';

function nextCartLine(item: CartItem, productId: string): CartItem {
  const next: CartItem = { productId, quantity: item.quantity };
  if (item.selected === false) next.selected = false;
  else if (item.selected === true) next.selected = true;
  return next;
}

/** Remap cart lines onto another store catalog by SKU (backend checkout groups by product.storeId). */
export function remapCartToStoreCatalog(
  previousCart: CartItem[],
  previousProducts: Product[],
  nextProducts: Product[],
): { remapped: CartItem[]; dropped: number } {
  const remapped: CartItem[] = [];
  let dropped = 0;
  for (const item of previousCart) {
    const previous = previousProducts.find((product) => product.id === item.productId);
    if (!previous?.sku) {
      dropped += 1;
      continue;
    }
    const match = nextProducts.find((product) => product.sku === previous.sku && product.inStock);
    if (!match) {
      dropped += 1;
      continue;
    }
    remapped.push(nextCartLine(item, match.id));
  }
  return { remapped, dropped };
}

/**
 * Remap only checked cart lines onto another store catalog. Unchecked lines are
 * left untouched so checking out selected items never drops or rewrites items
 * the customer did not choose.
 */
export function remapSelectedCartToStoreCatalog(
  previousCart: CartItem[],
  previousProducts: Product[],
  nextProducts: Product[],
): { cart: CartItem[]; remapped: CartItem[]; dropped: number } {
  const cart: CartItem[] = [];
  const remapped: CartItem[] = [];
  const byProductId = new Map<string, CartItem>();
  const uncheckedProductIds = new Set(
    previousCart
      .filter((item) => item.selected === false)
      .map((item) => item.productId),
  );
  let dropped = 0;
  for (const item of previousCart) {
    if (item.selected === false) {
      cart.push(item);
      byProductId.set(item.productId, item);
      continue;
    }
    const previous = previousProducts.find((product) => product.id === item.productId);
    if (!previous?.sku) {
      dropped += 1;
      continue;
    }
    const match = nextProducts.find((product) => product.sku === previous.sku && product.inStock);
    if (!match) {
      dropped += 1;
      continue;
    }
    // Never merge a checked line into an unchecked cart line: the unchecked
    // quantity must stay in the cart and out of this order. Keep the checked
    // line on its original product instead of creating a duplicate productId.
    if (uncheckedProductIds.has(match.id)) {
      const kept: CartItem = { ...item };
      cart.push(kept);
      remapped.push(kept);
      byProductId.set(kept.productId, kept);
      continue;
    }
    const existing = byProductId.get(match.id);
    if (existing) {
      // Both source lines are checked and now resolve to the same store
      // product; combine their quantities into one cart/order line.
      existing.quantity += item.quantity;
      continue;
    }
    const next = nextCartLine(item, match.id);
    cart.push(next);
    remapped.push(next);
    byProductId.set(next.productId, next);
  }
  return { cart, remapped, dropped };
}

export function checkoutItemsFingerprint(items: { productId: string; quantity: number }[]) {
  return items
    .map((item) => `${item.productId}:${item.quantity}`)
    .sort()
    .join('|');
}
