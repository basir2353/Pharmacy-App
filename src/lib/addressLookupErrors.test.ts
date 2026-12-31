import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ADDRESS_REVERSE_NO_RESULTS_MESSAGE,
  ADDRESS_SEARCH_NO_RESULTS_MESSAGE,
  classifyAddressLookupError,
} from './addressLookupErrors';

function apiError(message: string, status?: number, code?: string) {
  const error = new Error(message) as Error & { status?: number; code?: string };
  error.status = status;
  error.code = code;
  return error;
}

describe('address lookup error classification', () => {
  it('distinguishes upstream geocoder unavailability from no results', () => {
    const unavailable = classifyAddressLookupError(
      apiError('upstream failed', 503, 'GEOCODER_UNAVAILABLE'),
      'search',
    );
    assert.equal(unavailable.kind, 'unavailable');
    assert.equal(unavailable.retryable, true);
    assert.match(unavailable.message, /temporarily unavailable/i);
    assert.match(unavailable.message, /try again/i);

    const reverse = classifyAddressLookupError(
      apiError('upstream failed', 503, 'GEOCODER_UNAVAILABLE'),
      'reverse',
    );
    assert.equal(reverse.kind, 'unavailable');
    assert.notEqual(reverse.message, unavailable.message);
    assert.notEqual(reverse.message, ADDRESS_REVERSE_NO_RESULTS_MESSAGE);
  });

  it('distinguishes geocoder timeouts from GPS timeouts', () => {
    const backendTimeout = classifyAddressLookupError(
      apiError('upstream failed', 503, 'GEOCODER_TIMEOUT'),
      'reverse',
    );
    assert.equal(backendTimeout.kind, 'timeout');
    assert.equal(backendTimeout.retryable, true);
    assert.match(backendTimeout.message, /Address lookup timed out/i);

    const clientTimeout = classifyAddressLookupError(
      new Error('API timeout (https://api.example/addresses/reverse)'),
      'search',
    );
    assert.equal(clientTimeout.kind, 'timeout');
    assert.match(clientTimeout.message, /Address search timed out/i);
    assert.doesNotMatch(clientTimeout.message, /https?:\/\//i);
  });

  it('maps network failures to retryable connection guidance', () => {
    const failure = classifyAddressLookupError(new Error('Network request failed'), 'reverse');
    assert.equal(failure.kind, 'network');
    assert.equal(failure.retryable, true);
    assert.match(failure.message, /connection/i);
  });

  it('keeps Pakistan-only validation non-retryable and explicit', () => {
    const outside = classifyAddressLookupError(
      apiError('Delivery locations must be within Pakistan', 400),
      'reverse',
    );
    assert.equal(outside.kind, 'outside_pakistan');
    assert.equal(outside.retryable, false);
    assert.equal(outside.message, 'Delivery locations must be within Pakistan.');

    const save = classifyAddressLookupError(
      apiError('Delivery addresses are only supported in Pakistan', 400),
      'save',
    );
    assert.equal(save.kind, 'outside_pakistan');
  });

  it('preserves ordinary validation messages and keeps no-results copy distinct', () => {
    const validation = classifyAddressLookupError(
      new Error('Enter a valid Pakistani mobile number'),
      'save',
    );
    assert.equal(validation.kind, 'unknown');
    assert.equal(validation.message, 'Enter a valid Pakistani mobile number');
    assert.match(ADDRESS_SEARCH_NO_RESULTS_MESSAGE, /No matching places/i);
    assert.match(ADDRESS_REVERSE_NO_RESULTS_MESSAGE, /No address found/i);
    assert.notEqual(ADDRESS_SEARCH_NO_RESULTS_MESSAGE, ADDRESS_REVERSE_NO_RESULTS_MESSAGE);
  });
});
