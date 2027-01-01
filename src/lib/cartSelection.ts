import type { CartItem } from '../types';

export type CheckoutOrderItem = {
  productId: string;
  quantity: number;
};

export type CartSelectionSummary = {
  totalLines: number;
  selectedLines: number;
  totalQuantity: number;
  selectedQuantity: number;
  allSelected: boolean;
  noneSelected: boolean;
  someSelected: boolean;
};

export type CartSkuRequirement = {
  sku: string;
  quantity: number;
};

/** A cart line is selected unless it was explicitly unchecked. */
export function isCartItemSelected(item: Pick<CartItem, 'selected'>): boolean {
  return item.selected !== false;
}

export function getSelectedCartItems(items: readonly CartItem[]): CartItem[] {
  return items.filter((item) => isCartItemSelected(item));
}

export function getCartSelectionSummary(items: readonly CartItem[]): CartSelectionSummary {
  let selectedLines = 0;
  let selectedQuantity = 0;
  let totalQuantity = 0;
  for (const item of items) {
    totalQuantity += item.quantity;
    if (isCartItemSelected(item)) {
      selectedLines += 1;
      selectedQuantity += item.quantity;
    }
  }
  return {
    totalLines: items.length,
    selectedLines,
    totalQuantity,
    selectedQuantity,
    allSelected: items.length > 0 && selectedLines === items.length,
    noneSelected: selectedLines === 0,
    someSelected: selectedLines > 0 && selectedLines < items.length,
  };
}

export function setCartItemSelected(
  items: readonly CartItem[],
  productId: string,
  selected: boolean,
): CartItem[] {
  return items.map((item) =>
    item.productId === productId ? { ...item, selected } : item,
  );
}

export function toggleCartItemSelection(
  items: readonly CartItem[],
  productId: string,
): CartItem[] {
  const target = items.find((item) => item.productId === productId);
  if (!target) return items.slice();
  return setCartItemSelected(items, productId, !isCartItemSelected(target));
}

export function setAllCartItemsSelected(
  items: readonly CartItem[],
  selected: boolean,
): CartItem[] {
  return items.map((item) => ({ ...item, selected }));
}

/** Payload sent to /orders/plan and /orders/checkout: only checked lines. */
export function toSelectedCheckoutItems(items: readonly CartItem[]): CheckoutOrderItem[] {
  return getSelectedCartItems(items).map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
  }));
}

/** SKU demand used for delivery coverage and nearby availability: checked lines only. */
export function getSelectedCartSkuRequirements(
  items: readonly CartItem[],
  resolveSku: (productId: string) => string | undefined | null,
): CartSkuRequirement[] {
  const rows: CartSkuRequirement[] = [];
  for (const item of items) {
    if (!isCartItemSelected(item)) continue;
    const sku = resolveSku(item.productId);
    if (sku) rows.push({ sku, quantity: item.quantity });
  }
  return rows;
}

export function cartSkuRequirementsSignature(rows: readonly CartSkuRequirement[]): string {
  return rows.map((row) => `${row.sku}:${row.quantity}`).join('|');
}

export function removePurchasedCartItems(
  items: readonly CartItem[],
  purchasedItems: readonly Pick<CartItem, 'productId'>[],
): CartItem[] {
  const purchasedIds = new Set(purchasedItems.map((item) => item.productId));
  if (!purchasedIds.size) return items.slice();
  return items.filter((item) => !purchasedIds.has(item.productId));
}

/**
 * A failed checkout leaves the cart and its selection flags untouched. A
 * successful checkout removes only the lines that were actually purchased.
 */
export function applyCheckoutResultToCart(input: {
  cart: readonly CartItem[];
  purchasedItems: readonly Pick<CartItem, 'productId'>[];
  succeeded: boolean;
}): CartItem[] {
  if (!input.succeeded) return input.cart.slice();
  return removePurchasedCartItems(input.cart, input.purchasedItems);
}

export type CartQuoteForTotals = {
  discount?: number;
  total?: number;
} | null | undefined;

/**
 * Totals for the selected cart lines only. The backend quote, when present
 * and current for the selection, is authoritative; otherwise fall back to the
 * selected product subtotal minus any applied promo discount.
 */
export function computeSelectedCartTotals(input: {
  cart: readonly CartItem[];
  priceOf: (productId: string) => number | undefined | null;
  quote?: CartQuoteForTotals;
  activePromoDiscount?: number | null;
}): {
  subtotal: number;
  discount: number;
  total: number;
  selectedLines: number;
  selectedQuantity: number;
} {
  const selected = getSelectedCartItems(input.cart);
  if (!selected.length) {
    return { subtotal: 0, discount: 0, total: 0, selectedLines: 0, selectedQuantity: 0 };
  }
  let subtotal = 0;
  let selectedQuantity = 0;
  for (const item of selected) {
    subtotal += (input.priceOf(item.productId) ?? 0) * item.quantity;
    selectedQuantity += item.quantity;
  }
  const quote = input.quote ?? null;
  const discount = quote?.discount ?? input.activePromoDiscount ?? 0;
  const total = quote?.total ?? Math.max(0, subtotal - discount);
  return {
    subtotal,
    discount,
    total,
    selectedLines: selected.length,
    selectedQuantity,
  };
}
