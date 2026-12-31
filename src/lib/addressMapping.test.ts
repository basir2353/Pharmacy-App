import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Address } from '../types';
import { mapAddress } from './addressMapping';

describe('mapAddress', () => {
  it('preserves structured delivery fields returned by the backend', () => {
    const mapped = mapAddress({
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
      landmark: 'Near park',
      phone: '03001234567',
      deliveryInstructions: 'Call on arrival',
      latitude: 24.8607,
      longitude: 67.0011,
    });

    assert.equal(mapped.recipientName, 'Ayesha Khan');
    assert.equal(mapped.houseNo, '12');
    assert.equal(mapped.area, 'Clifton');
    assert.equal(mapped.subCity, 'Clifton');
    assert.equal(mapped.deliveryInstructions, 'Call on arrival');
    assert.equal(mapped.lat, 24.8607);
    assert.equal(mapped.lng, 67.0011);
  });

  it('keeps missing optional fields empty rather than inventing values', () => {
    const remote: Address = {
      id: 'addr-2',
      label: 'Work',
      line: 'Old address',
      subCity: 'Saddar',
    };
    const mapped = mapAddress(remote);

    assert.equal(mapped.recipientName, '');
    assert.equal(mapped.houseNo, '');
    assert.equal(mapped.area, 'Saddar');
    assert.equal(mapped.subCity, 'Saddar');
    assert.equal(mapped.deliveryInstructions, '');
    assert.equal(mapped.state, '');
    assert.equal(mapped.country, '');
    assert.equal(mapped.latitude, null);
    assert.equal(mapped.longitude, null);
  });
});
