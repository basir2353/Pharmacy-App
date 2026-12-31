import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Address } from '../types';
import {
  isAddressComplete,
  missingAddressFields,
  normalizePakistanMobile,
  normalizePakistanRegion,
} from './addressComplete';

const completeAddress: Address = {
  id: 'addr-1',
  label: 'Home',
  line: '12, Main Boulevard, Clifton, Karachi',
  recipientName: 'Ayesha Khan',
  houseNo: '12',
  street: 'Main Boulevard',
  area: 'Clifton',
  subCity: 'Clifton',
  city: 'Karachi',
  state: 'Sindh',
  country: 'Pakistan',
  phone: '+923001234567',
  latitude: 24.8607,
  longitude: 67.0011,
  deliveryInstructions: 'Call on arrival',
};

describe('address completeness', () => {
  it('accepts a complete delivery address with all required structured fields', () => {
    assert.equal(isAddressComplete(completeAddress), true);
    assert.deepEqual(missingAddressFields(completeAddress), []);
  });

  it('accepts region, country and phone variants supported by the backend', () => {
    assert.equal(normalizePakistanRegion('sindh'), 'Sindh');
    assert.equal(normalizePakistanRegion('Islamabad capital territory'), 'Islamabad Capital Territory');
    assert.equal(normalizePakistanMobile('+92 300 1234567'), '03001234567');
    assert.equal(isAddressComplete({ ...completeAddress, state: 'SINDH', country: 'PK' }), true);
  });

  it('treats legacy rows missing structured delivery fields as incomplete', () => {
    const legacy: Address = {
      id: 'legacy-1',
      label: 'Home',
      line: 'Old address',
      city: 'Karachi',
      latitude: 24.8607,
      longitude: 67.0011,
      phone: '03001234567',
    };
    assert.equal(isAddressComplete(legacy), false);
    const missing = missingAddressFields(legacy);
    assert.ok(missing.includes('recipient name'));
    assert.ok(missing.includes('house / flat no.'));
    assert.ok(missing.includes('street'));
    assert.ok(missing.includes('area'));
    assert.ok(missing.includes('state / province'));
    assert.ok(missing.includes('country (Pakistan only)'));
  });

  it('treats N/A and Local area placeholders as missing information', () => {
    const placeholders: Address = {
      ...completeAddress,
      houseNo: 'N/A',
      area: 'Local area',
      subCity: 'Local area',
    };
    const missing = missingAddressFields(placeholders);
    assert.ok(missing.includes('house / flat no.'));
    assert.ok(missing.includes('area'));
    assert.equal(isAddressComplete(placeholders), false);
  });

  it('rejects invalid state, country, phone and map pin', () => {
    const invalid: Address = {
      ...completeAddress,
      state: 'Not a province',
      country: 'India',
      phone: '1234',
      latitude: null,
      longitude: null,
    };
    const missing = missingAddressFields(invalid);
    assert.ok(missing.includes('phone'));
    assert.ok(missing.includes('state / province'));
    assert.ok(missing.includes('country (Pakistan only)'));
    assert.ok(missing.includes('map pin'));
  });
});
