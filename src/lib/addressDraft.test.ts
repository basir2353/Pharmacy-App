import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GeocodedPlace } from '../types';
import {
  addressToDraft,
  applyCoordsToDraft,
  applyPlaceToDraft,
  buildAddressInput,
  clearDraftLocation,
  emptyAddressDraft,
  normalizeGeocodedCountry,
  normalizeGeocodedRegion,
  placeFromMapResult,
  validCoordinatePair,
} from './addressDraft';

function place(overrides: Partial<GeocodedPlace> = {}): GeocodedPlace {
  return {
    displayName:
      'Street 5, F-10, Islamabad, Islamabad Capital Territory, 44000, Pakistan',
    street: 'Street 5',
    subCity: 'F-10',
    city: 'Islamabad',
    state: 'Islamabad Capital Territory',
    country: 'Pakistan',
    postalCode: '44000',
    latitude: 33.6938,
    longitude: 73.0158,
    ...overrides,
  };
}

function draftWithPersonalDetails() {
  return {
    ...emptyAddressDraft(),
    label: 'Home',
    recipientName: 'Ayesha Khan',
    houseNo: 'House 12',
    phone: '+92 300 1234567',
    deliveryInstructions: 'Call on arrival',
    landmark: 'Near park',
  };
}

describe('address region/country normalization', () => {
  it('maps Nominatim variants onto backend-supported Pakistan regions', () => {
    assert.equal(normalizeGeocodedRegion('ICT'), 'Islamabad Capital Territory');
    assert.equal(normalizeGeocodedRegion('Islamabad District'), 'Islamabad Capital Territory');
    assert.equal(normalizeGeocodedRegion('Punjab'), 'Punjab');
    assert.equal(normalizeGeocodedRegion('Sindh'), 'Sindh');
    assert.equal(normalizeGeocodedRegion('Khyber Pakhtunkhwa'), 'Khyber Pakhtunkhwa');
    assert.equal(normalizeGeocodedRegion('Balochistan'), 'Balochistan');
    assert.equal(normalizeGeocodedRegion('Gilgit-Baltistan'), 'Gilgit-Baltistan');
    assert.equal(normalizeGeocodedRegion('Azad Kashmir'), 'Azad Jammu & Kashmir');
  });

  it('normalizes Pakistan country variants and preserves foreign country text', () => {
    assert.equal(normalizeGeocodedCountry('Pakistan'), 'Pakistan');
    assert.equal(normalizeGeocodedCountry('PK'), 'Pakistan');
    assert.equal(normalizeGeocodedCountry('pak'), 'Pakistan');
    assert.equal(normalizeGeocodedCountry('India'), 'India');
    assert.equal(normalizeGeocodedCountry(''), '');
  });
});

describe('coordinate validation', () => {
  it('rejects missing, non-finite, wrong-type, and out-of-range coordinates', () => {
    assert.equal(validCoordinatePair(null, 74), null);
    assert.equal(validCoordinatePair(33, undefined), null);
    assert.equal(validCoordinatePair(Number.NaN, 74), null);
    assert.equal(validCoordinatePair(33, Number.POSITIVE_INFINITY), null);
    assert.equal(validCoordinatePair(91, 74), null);
    assert.equal(validCoordinatePair(33, 181), null);
    assert.equal(validCoordinatePair('33', '74'), null);
  });

  it('accepts valid coordinates including valid extremes', () => {
    assert.deepEqual(validCoordinatePair(33.6844, 73.0479), {
      latitude: 33.6844,
      longitude: 73.0479,
    });
    assert.deepEqual(validCoordinatePair(90, 180), { latitude: 90, longitude: 180 });
    assert.deepEqual(validCoordinatePair(-90, -180), { latitude: -90, longitude: -180 });
  });

  it('drops missing or invalid saved address coordinates instead of copying them', () => {
    const missing = addressToDraft({ id: 'a', label: 'Home', line: 'F-10, Islamabad' });
    assert.equal(missing.latitude, null);
    assert.equal(missing.longitude, null);

    const invalid = addressToDraft({
      id: 'a',
      label: 'Home',
      line: 'F-10, Islamabad',
      latitude: 200,
      longitude: 73,
    });
    assert.equal(invalid.latitude, null);
    assert.equal(invalid.longitude, null);
  });
});

describe('GPS-selected address', () => {
  it('applies reverse-geocoded fields and saves the normalized address structure', () => {
    const resolved = applyPlaceToDraft(draftWithPersonalDetails(), place());
    assert.equal(resolved.street, 'Street 5');
    assert.equal(resolved.area, 'F-10');
    assert.equal(resolved.city, 'Islamabad');
    assert.equal(resolved.state, 'Islamabad Capital Territory');
    assert.equal(resolved.country, 'Pakistan');
    assert.equal(resolved.postalCode, '44000');
    assert.equal(resolved.latitude, 33.6938);
    assert.equal(resolved.longitude, 73.0158);
    assert.equal(resolved.recipientName, 'Ayesha Khan');
    assert.equal(resolved.houseNo, 'House 12');

    const input = buildAddressInput(resolved);
    assert.equal(input.label, 'Home');
    assert.equal(input.recipientName, 'Ayesha Khan');
    assert.equal(input.houseNo, 'House 12');
    assert.equal(input.street, 'Street 5');
    assert.equal(input.area, 'F-10');
    assert.equal(input.subCity, 'F-10');
    assert.equal(input.city, 'Islamabad');
    assert.equal(input.state, 'Islamabad Capital Territory');
    assert.equal(input.country, 'Pakistan');
    assert.equal(input.postalCode, '44000');
    assert.equal(input.phone, '+92 300 1234567');
    assert.equal(input.latitude, 33.6938);
    assert.equal(input.longitude, 73.0158);
    assert.equal(
      input.line,
      'House 12, Street 5, F-10, Islamabad, Islamabad Capital Territory, 44000, Pakistan',
    );
  });

  it('keeps only the pin when reverse geocoding fails and clears stale location text', () => {
    const islamabadDraft = applyPlaceToDraft(draftWithPersonalDetails(), place());
    const next = applyCoordsToDraft(islamabadDraft, { latitude: 31.5204, longitude: 74.3587 });
    assert.equal(next.latitude, 31.5204);
    assert.equal(next.longitude, 74.3587);
    assert.equal(next.street, '');
    assert.equal(next.area, '');
    assert.equal(next.city, '');
    assert.equal(next.state, '');
    assert.equal(next.country, '');
    assert.equal(next.postalCode, '');
    assert.equal(next.line, '');
    assert.equal(next.recipientName, 'Ayesha Khan');
    assert.equal(next.houseNo, 'House 12');
    assert.equal(next.phone, '+92 300 1234567');
  });

  it('does not overwrite an existing pin with invalid coordinates', () => {
    const draft = applyPlaceToDraft(draftWithPersonalDetails(), place());
    const next = applyCoordsToDraft(draft, { latitude: 120, longitude: 74.3587 });
    assert.equal(next, draft);
  });

  it('clears both pin and location text when an outside-Pakistan location is rejected', () => {
    const draft = applyPlaceToDraft(draftWithPersonalDetails(), place());
    const next = clearDraftLocation(draft);
    assert.equal(next.latitude, null);
    assert.equal(next.longitude, null);
    assert.equal(next.street, '');
    assert.equal(next.area, '');
    assert.equal(next.city, '');
    assert.equal(next.state, '');
    assert.equal(next.country, '');
    assert.equal(next.line, '');
    assert.equal(next.recipientName, 'Ayesha Khan');
    assert.equal(next.houseNo, 'House 12');
  });
});

describe('typed/search-selected Islamabad address', () => {
  it('resolves a selected search result with coordinates and formatted address', () => {
    const searchResult = place({
      displayName: 'F-10 Markaz, F-10, Islamabad, Islamabad Capital Territory, Pakistan',
      street: 'F-10 Markaz',
      subCity: 'F-10',
      city: 'Islamabad',
      state: 'ICT',
      country: 'PK',
      postalCode: '',
      latitude: 33.6936,
      longitude: 73.0134,
    });
    const draft = applyPlaceToDraft(draftWithPersonalDetails(), searchResult);
    assert.equal(draft.street, 'F-10 Markaz');
    assert.equal(draft.area, 'F-10');
    assert.equal(draft.city, 'Islamabad');
    assert.equal(draft.state, 'Islamabad Capital Territory');
    assert.equal(draft.country, 'Pakistan');
    assert.equal(draft.postalCode, '');
    assert.equal(draft.latitude, 33.6936);
    assert.equal(draft.longitude, 73.0134);

    const input = buildAddressInput(draft);
    assert.equal(input.area, 'F-10');
    assert.equal(input.subCity, 'F-10');
    assert.equal(input.city, 'Islamabad');
    assert.equal(input.state, 'Islamabad Capital Territory');
    assert.equal(input.country, 'Pakistan');
    assert.equal(input.latitude, 33.6936);
    assert.equal(input.longitude, 73.0134);
    assert.equal(
      input.line,
      'House 12, F-10 Markaz, F-10, Islamabad, Islamabad Capital Territory, Pakistan',
    );
  });

  it('ignores a result without valid coordinates', () => {
    const draft = emptyAddressDraft();
    assert.equal(applyPlaceToDraft(draft, place({ latitude: Number.NaN })), draft);
    assert.equal(applyPlaceToDraft(draft, place({ longitude: 200 })), draft);
  });
});

describe('map-selected location in another city', () => {
  it('replaces stale Islamabad location fields with Lahore fields and preserves personal fields', () => {
    const islamabadDraft = applyPlaceToDraft(draftWithPersonalDetails(), place());
    const lahore = place({
      displayName: 'MM Alam Road, Gulberg III, Lahore Cantt, Punjab, Pakistan',
      street: 'MM Alam Road',
      subCity: 'Gulberg III',
      city: 'Lahore Cantt',
      state: 'Punjab',
      country: 'Pakistan',
      postalCode: '',
      latitude: 31.5204,
      longitude: 74.3587,
    });
    const moved = applyPlaceToDraft(islamabadDraft, lahore);
    assert.equal(moved.street, 'MM Alam Road');
    assert.equal(moved.area, 'Gulberg III');
    assert.equal(moved.city, 'Lahore Cantt');
    assert.equal(moved.state, 'Punjab');
    assert.equal(moved.country, 'Pakistan');
    assert.equal(moved.postalCode, '');
    assert.equal(moved.line, 'MM Alam Road, Gulberg III, Lahore Cantt, Punjab, Pakistan');
    assert.equal(moved.latitude, 31.5204);
    assert.equal(moved.longitude, 74.3587);
    assert.equal(moved.label, 'Home');
    assert.equal(moved.recipientName, 'Ayesha Khan');
    assert.equal(moved.houseNo, 'House 12');
    assert.equal(moved.phone, '+92 300 1234567');

    const input = buildAddressInput(moved);
    const serialized = JSON.stringify(input);
    assert.equal(serialized.includes('Islamabad'), false);
    assert.equal(serialized.includes('F-10'), false);
    assert.equal(input.latitude, 31.5204);
    assert.equal(input.longitude, 74.3587);
    assert.equal(input.city, 'Lahore Cantt');
    assert.equal(input.area, 'Gulberg III');
  });

  it('converts a pending map result into a normalized place', () => {
    const result = placeFromMapResult({
      latitude: 31.5204,
      longitude: 74.3587,
      street: 'MM Alam Road',
      subCity: 'Gulberg III',
      city: 'Lahore Cantt',
      state: 'Punjab',
      country: 'Pakistan',
    });
    assert.equal(result.displayName, 'MM Alam Road, Gulberg III, Lahore Cantt, Punjab, Pakistan');
    assert.equal(result.street, 'MM Alam Road');
    assert.equal(result.subCity, 'Gulberg III');
    assert.equal(result.city, 'Lahore Cantt');
    assert.equal(result.latitude, 31.5204);
    assert.equal(result.longitude, 74.3587);
  });
});

describe('buildAddressInput', () => {
  it('trims values, mirrors area into subCity, and does not fabricate coordinates', () => {
    const draft = {
      ...draftWithPersonalDetails(),
      label: '  Home  ',
      recipientName: '  Ayesha Khan ',
      houseNo: ' House 12 ',
      street: ' Street 5 ',
      area: ' F-10 ',
      city: ' Islamabad ',
      state: ' Islamabad Capital Territory ',
      country: ' Pakistan ',
      postalCode: ' 44000 ',
      landmark: ' Near park ',
      phone: ' +92 300 1234567 ',
      latitude: null,
      longitude: null,
    };
    const input = buildAddressInput(draft, { forceDefault: true });
    assert.equal(input.label, 'Home');
    assert.equal(input.recipientName, 'Ayesha Khan');
    assert.equal(input.houseNo, 'House 12');
    assert.equal(input.street, 'Street 5');
    assert.equal(input.area, 'F-10');
    assert.equal(input.subCity, 'F-10');
    assert.equal(input.city, 'Islamabad');
    assert.equal(input.state, 'Islamabad Capital Territory');
    assert.equal(input.country, 'Pakistan');
    assert.equal(input.postalCode, '44000');
    assert.equal(input.landmark, 'Near park');
    assert.equal(input.latitude, null);
    assert.equal(input.longitude, null);
    assert.equal(input.isDefault, true);
    assert.equal(
      input.line,
      'House 12, Street 5, F-10, Islamabad, Islamabad Capital Territory, 44000, Pakistan',
    );
  });

  it('round-trips a saved address through the shared draft without losing fields', () => {
    const draft = addressToDraft({
      id: 'addr-1',
      label: 'Home',
      line: 'House 12, Street 5, F-10, Islamabad, Islamabad Capital Territory, 44000, Pakistan',
      recipientName: 'Ayesha Khan',
      houseNo: 'House 12',
      street: 'Street 5',
      area: 'F-10',
      subCity: 'F-10',
      city: 'Islamabad',
      state: 'Islamabad Capital Territory',
      country: 'Pakistan',
      postalCode: '44000',
      landmark: 'Near park',
      phone: '+923001234567',
      latitude: 33.6938,
      longitude: 73.0158,
      isDefault: true,
    });
    const input = buildAddressInput(draft);
    assert.equal(input.area, 'F-10');
    assert.equal(input.subCity, 'F-10');
    assert.equal(input.city, 'Islamabad');
    assert.equal(input.latitude, 33.6938);
    assert.equal(input.longitude, 73.0158);
    assert.equal(input.isDefault, true);
  });
});
