import type { Address } from '../types';

export function mapAddress(item: Address): Address {
  const latitude = item.latitude ?? item.lat ?? null;
  const longitude = item.longitude ?? item.lng ?? null;
  const subCity = item.subCity ?? item.area ?? '';
  return {
    id: item.id,
    label: item.label,
    line: item.line,
    recipientName: item.recipientName ?? '',
    houseNo: item.houseNo ?? '',
    street: item.street ?? '',
    area: item.area ?? subCity,
    subCity,
    city: item.city ?? '',
    state: item.state ?? '',
    country: item.country ?? '',
    postalCode: item.postalCode ?? '',
    landmark: item.landmark ?? '',
    phone: item.phone ?? '',
    deliveryInstructions: item.deliveryInstructions ?? '',
    latitude,
    longitude,
    lat: latitude,
    lng: longitude,
    isDefault: Boolean(item.isDefault),
  };
}
