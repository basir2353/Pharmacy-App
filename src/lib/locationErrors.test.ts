import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  LocationError,
  locationErrorMessage,
  mapLocationFailure,
} from './locationErrors';

describe('location error distinctions', () => {
  it('maps permission denied, GPS disabled, and GPS timeout to distinct messages', () => {
    const permission = mapLocationFailure(1);
    const disabled = mapLocationFailure(2);
    const timeout = mapLocationFailure(3);

    assert.equal(permission.code, 'LOCATION_PERMISSION_DENIED');
    assert.equal(disabled.code, 'LOCATION_GPS_DISABLED');
    assert.equal(timeout.code, 'LOCATION_TIMEOUT');
    assert.match(locationErrorMessage(permission), /permission denied/i);
    assert.match(locationErrorMessage(disabled), /GPS is disabled/i);
    assert.match(locationErrorMessage(timeout), /Timed out waiting for GPS/i);
    assert.equal(
      new Set([
        locationErrorMessage(permission),
        locationErrorMessage(disabled),
        locationErrorMessage(timeout),
      ]).size,
      3,
    );
  });

  it('preserves a provider message for unavailable location and keeps retry guidance', () => {
    const error = new LocationError('LOCATION_UNAVAILABLE', 'Location provider unavailable');
    assert.equal(locationErrorMessage(error), 'Location provider unavailable');
    assert.match(locationErrorMessage(new Error('boom')), /boom/);
  });
});
