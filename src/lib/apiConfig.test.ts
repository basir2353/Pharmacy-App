import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  PRODUCTION_API_BASE_URL,
  isReleaseApiUnconfigured,
  resolveApiCandidateTimeoutMs as resolveReleaseTimeoutMs,
  resolveApiCandidates as resolveReleaseCandidates,
} from './apiConfig.release';
import { DEFAULT_API_REQUEST_TIMEOUT_MS } from './apiConfig.shared';
import {
  LOCAL_DEBUG_API_TIMEOUT_MS,
  buildDebugApiCandidates,
  resolveDebugCandidateTimeoutMs,
} from './apiConfig.debugPolicy';

const RAILWAY_HTTPS = 'https://hera-api-production-fd853786.up.railway.app';

describe('API config candidates', () => {
  it('keeps release builds Railway HTTPS only', () => {
    assert.equal(PRODUCTION_API_BASE_URL, RAILWAY_HTTPS);
    assert.equal(isReleaseApiUnconfigured(), false);
    assert.deepEqual(resolveReleaseCandidates(), [RAILWAY_HTTPS]);
    assert.equal(resolveReleaseTimeoutMs(RAILWAY_HTTPS, 60000), 60000);
  });

  it('preserves Android ADB reverse, emulator, iOS localhost, LAN override, and Railway fallback', () => {
    const lan = 'http://192.168.1.20:4000';
    assert.deepEqual(buildDebugApiCandidates('android', lan, RAILWAY_HTTPS), [
      'http://127.0.0.1:4000',
      'http://10.0.2.2:4000',
      lan,
      RAILWAY_HTTPS,
    ]);
    assert.deepEqual(buildDebugApiCandidates('ios', lan, RAILWAY_HTTPS), [
      'http://localhost:4000',
      lan,
      RAILWAY_HTTPS,
    ]);
    assert.deepEqual(buildDebugApiCandidates('android', '', RAILWAY_HTTPS), [
      'http://127.0.0.1:4000',
      'http://10.0.2.2:4000',
      RAILWAY_HTTPS,
    ]);
  });

  it('bounds ordinary local debug timeouts while preserving Railway and explicit long timeouts', () => {
    for (const localBase of [
      'http://127.0.0.1:4000',
      'http://10.0.2.2:4000',
      'http://192.168.1.20:4000',
    ]) {
      assert.equal(
        resolveDebugCandidateTimeoutMs(
          localBase,
          DEFAULT_API_REQUEST_TIMEOUT_MS,
          RAILWAY_HTTPS,
        ),
        LOCAL_DEBUG_API_TIMEOUT_MS,
      );
      assert.equal(resolveDebugCandidateTimeoutMs(localBase, 90000, RAILWAY_HTTPS), 90000);
    }
    assert.equal(
      resolveDebugCandidateTimeoutMs(
        RAILWAY_HTTPS,
        DEFAULT_API_REQUEST_TIMEOUT_MS,
        RAILWAY_HTTPS,
      ),
      DEFAULT_API_REQUEST_TIMEOUT_MS,
    );
  });
});
