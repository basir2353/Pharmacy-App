import type { Address } from '../types';

export const PAKISTAN_REGIONS = [
  'Punjab',
  'Sindh',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Islamabad Capital Territory',
  'Gilgit-Baltistan',
  'Azad Jammu & Kashmir',
] as const;

const PAKISTAN_COUNTRY_VALUES = new Set(['pk', 'pakistan', 'pak']);
const PLACEHOLDER_VALUES = new Set(['n/a', 'local area']);

function trimmed(value: string | null | undefined): string {
  return String(value ?? '').trim();
}

function isUsable(value: string | null | undefined, minLength: number): boolean {
  const text = trimmed(value);
  return text.length >= minLength && !PLACEHOLDER_VALUES.has(text.toLowerCase());
}

export function normalizePakistanRegion(value: string | null | undefined): string | null {
  const normalized = trimmed(value).toLowerCase();
  return PAKISTAN_REGIONS.find((region) => region.toLowerCase() === normalized) ?? null;
}

export function isPakistanCountry(value: string | null | undefined): boolean {
  return PAKISTAN_COUNTRY_VALUES.has(trimmed(value).toLowerCase());
}

export function normalizePakistanMobile(value: string | null | undefined): string | null {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(4);
  else if (digits.startsWith('92')) digits = digits.slice(2);
  if (/^3\d{9}$/.test(digits)) digits = `0${digits}`;
  return /^03\d{9}$/.test(digits) ? digits : null;
}

export function missingAddressFields(address: Address | null | undefined): string[] {
  if (!address) return ['address'];
  const missing: string[] = [];
  if (!isUsable(address.recipientName, 2)) missing.push('recipient name');
  if (!normalizePakistanMobile(address.phone)) missing.push('phone');
  if (!isUsable(address.houseNo, 1)) missing.push('house / flat no.');
  if (!isUsable(address.street, 2)) missing.push('street');
  const area = trimmed(address.area) || trimmed(address.subCity);
  if (!isUsable(area, 2)) missing.push('area');
  if (!isUsable(address.city, 2)) missing.push('city');
  if (!normalizePakistanRegion(address.state)) missing.push('state / province');
  if (!isPakistanCountry(address.country)) missing.push('country (Pakistan only)');
  const lat = address.latitude ?? address.lat ?? null;
  const lng = address.longitude ?? address.lng ?? null;
  if (
    lat == null ||
    lng == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    missing.push('map pin');
  }
  return missing;
}

export function isAddressComplete(address: Address | null | undefined): boolean {
  return missingAddressFields(address).length === 0;
}
