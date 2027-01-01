import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { computeCheckoutKeyboardInset } from './checkoutKeyboard';

describe('checkout keyboard inset', () => {
  it('uses the safe-area bottom when the keyboard is closed', () => {
    assert.equal(
      computeCheckoutKeyboardInset({
        platform: 'android',
        rootHeight: 780,
        keyboard: null,
        safeAreaBottom: 48,
      }),
      48,
    );
    assert.equal(
      computeCheckoutKeyboardInset({
        platform: 'ios',
        rootHeight: 852,
        keyboard: null,
        safeAreaBottom: 34,
      }),
      34,
    );
    assert.equal(
      computeCheckoutKeyboardInset({
        platform: 'android',
        rootHeight: 780,
        keyboard: null,
        safeAreaBottom: 0,
      }),
      16,
    );
  });

  it('lifts the footer above the IME on Android edge-to-edge', () => {
    // Full-height root behind the IME; RN reports height excluding the nav bar.
    const inset = computeCheckoutKeyboardInset({
      platform: 'android',
      rootHeight: 780,
      keyboard: { height: 300, screenY: 780, screenHeight: 780 },
      safeAreaBottom: 48,
    });
    assert.equal(inset, 348);
    // Footer bottom = root bottom - inset = 432 = IME top (780 - 300 - 48).
    assert.equal(780 - inset, 432);
  });

  it('does not double-pad when adjustResize already shrank the window', () => {
    const inset = computeCheckoutKeyboardInset({
      platform: 'android',
      rootHeight: 432,
      keyboard: { height: 300, screenY: 780, screenHeight: 780 },
      safeAreaBottom: 48,
    });
    assert.equal(inset, 16);
    // Footer remains above the keyboard with a small gap.
    assert.ok(432 - inset <= 432);
  });

  it('uses keyboard top on iOS and handles zero nav inset', () => {
    const ios = computeCheckoutKeyboardInset({
      platform: 'ios',
      rootHeight: 852,
      keyboard: { height: 336, screenY: 516, screenHeight: 852 },
      safeAreaBottom: 34,
    });
    assert.equal(ios, 336);
    assert.equal(852 - ios, 516);

    // Floating iPad keyboard: screenY is its actual top edge.
    const floating = computeCheckoutKeyboardInset({
      platform: 'ios',
      rootHeight: 852,
      keyboard: { height: 250, screenY: 400, screenHeight: 852 },
      safeAreaBottom: 20,
    });
    assert.equal(floating, 452);

    const androidGesture = computeCheckoutKeyboardInset({
      platform: 'android',
      rootHeight: 780,
      keyboard: { height: 300, screenY: 780, screenHeight: 780 },
      safeAreaBottom: 0,
    });
    assert.equal(androidGesture, 300);
  });

  it('ignores invalid or missing keyboard measurements', () => {
    assert.equal(
      computeCheckoutKeyboardInset({
        platform: 'android',
        rootHeight: 0,
        keyboard: { height: 300, screenY: 780, screenHeight: 780 },
        safeAreaBottom: 20,
      }),
      20,
    );
    assert.equal(
      computeCheckoutKeyboardInset({
        platform: 'android',
        rootHeight: 780,
        keyboard: { height: 0, screenY: 780, screenHeight: 780 },
        safeAreaBottom: 20,
      }),
      20,
    );
  });
});
