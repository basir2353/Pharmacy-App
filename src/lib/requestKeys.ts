/** Pure request-key/derivation helpers used to keep React effects stable. */

export type CartIdentityItem = {
  productId: string;
  quantity: number;
};

export function cartItemsSignature(items: readonly CartIdentityItem[]): string {
  return items.map((item) => `${item.productId}:${item.quantity}`).join('|');
}

export type QuoteProductInfo = {
  storeId?: string;
  rxRequired?: boolean;
};

export function resolveCartQuoteState(
  cart: readonly CartIdentityItem[],
  resolveProduct: (productId: string) => QuoteProductInfo | undefined | null,
): { missingProductIds: string[]; needsPrescription: boolean } {
  const missingProductIds: string[] = [];
  let needsPrescription = false;
  for (const item of cart) {
    const product = resolveProduct(item.productId);
    // Lines without a known store cannot be priced yet (restored cart still hydrating).
    if (!product?.storeId) {
      missingProductIds.push(item.productId);
      continue;
    }
    if (product.rxRequired) needsPrescription = true;
  }
  return { missingProductIds, needsPrescription };
}

export function catalogRefreshKey(storeId: string | null | undefined): string {
  return `catalog:${storeId || 'all'}`;
}

export type NearbyAddressKeyInput = {
  id?: string;
  line?: string;
  houseNo?: string;
  street?: string;
  area?: string;
  subCity?: string;
  city?: string;
  state?: string;
  country?: string;
  phone?: string;
  landmark?: string;
  lat?: number | null;
  lng?: number | null;
  latitude?: number | null;
  longitude?: number | null;
};

export function buildNearbyRequestKey(input: {
  address: NearbyAddressKeyInput;
  deliveryType?: string;
  skus?: readonly { sku: string; quantity: number }[];
}): string {
  const address = input.address;
  return JSON.stringify([
    input.deliveryType ?? '',
    address.id ?? '',
    address.line ?? '',
    address.houseNo ?? '',
    address.street ?? '',
    address.area ?? address.subCity ?? '',
    address.city ?? '',
    address.state ?? '',
    address.country ?? '',
    address.phone ?? '',
    address.landmark ?? '',
    address.lat ?? address.latitude ?? '',
    address.lng ?? address.longitude ?? '',
    (input.skus ?? []).map((row) => `${row.sku}:${row.quantity}`).join(','),
  ]);
}
