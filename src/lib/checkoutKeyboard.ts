export type CheckoutKeyboardMetrics = {
  height: number;
  screenY: number;
  screenHeight: number;
};

type KeyboardInsetInput = {
  platform: string;
  /** Visible height of the checkout screen root, including any window resize. */
  rootHeight: number;
  keyboard: CheckoutKeyboardMetrics | null;
  /** Bottom safe-area inset (navigation bar at rest) in dp. */
  safeAreaBottom: number;
};

const MIN_KEYBOARD_GAP = 16;

/**
 * Bottom padding for the checkout root so the fixed footer (Place Order)
 * stays visible above the Android/iOS keyboard.
 *
 * Android edge-to-edge does not resize the window for the IME, so the root
 * keeps its full height and needs padding equal to the space covered by the
 * keyboard. When a device/window still resizes via adjustResize, the root is
 * already above the keyboard and the overlap is zero.
 */
export function computeCheckoutKeyboardInset(input: KeyboardInsetInput): number {
  const safeAreaBottom =
    Number.isFinite(input.safeAreaBottom) && input.safeAreaBottom > 0
      ? input.safeAreaBottom
      : 0;
  const restingBottom = Math.max(safeAreaBottom, MIN_KEYBOARD_GAP);
  const keyboard = input.keyboard;
  if (!keyboard) return restingBottom;

  const keyboardHeight =
    Number.isFinite(keyboard.height) && keyboard.height > 0 ? keyboard.height : 0;
  if (
    keyboardHeight <= 0 ||
    !Number.isFinite(input.rootHeight) ||
    input.rootHeight <= 0 ||
    !Number.isFinite(keyboard.screenHeight) ||
    keyboard.screenHeight <= 0
  ) {
    return restingBottom;
  }

  let keyboardTop: number;
  if (input.platform === 'ios') {
    const hasValidScreenY =
      Number.isFinite(keyboard.screenY) &&
      keyboard.screenY > 0 &&
      keyboard.screenY <= keyboard.screenHeight;
    keyboardTop = hasValidScreenY
      ? keyboard.screenY
      : keyboard.screenHeight - keyboardHeight;
  } else {
    // React Native Android reports IME height above the navigation bar
    // (`imeInsets.bottom - barsInsets.bottom`). screenY can be the full
    // visible frame under edge-to-edge, so derive the IME top from height.
    keyboardTop = keyboard.screenHeight - (keyboardHeight + safeAreaBottom);
  }

  const overlap = Math.max(0, input.rootHeight - keyboardTop);
  return Math.ceil(Math.max(MIN_KEYBOARD_GAP, overlap));
}
