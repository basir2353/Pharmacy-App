import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  LOGOUT_CANCEL_LABEL,
  LOGOUT_CONFIRM_LABEL,
  LOGOUT_CONFIRM_MESSAGE,
  LOGOUT_CONFIRM_TITLE,
  buildLogoutConfirmation,
  createLogoutGate,
} from './logoutConfirmation';

describe('logout confirmation dialog', () => {
  it('uses the required title and Cancel/Logout buttons', () => {
    const dialog = buildLogoutConfirmation({ onLogout: () => undefined });
    assert.equal(dialog.title, 'Are you sure you want to logout?');
    assert.equal(dialog.title, LOGOUT_CONFIRM_TITLE);
    assert.equal(dialog.message, LOGOUT_CONFIRM_MESSAGE);
    assert.equal(LOGOUT_CANCEL_LABEL, 'Cancel');
    assert.equal(LOGOUT_CONFIRM_LABEL, 'Logout');
    assert.deepEqual(
      dialog.buttons.map((button) => [button.text, button.style]),
      [
        ['Cancel', 'cancel'],
        ['Logout', 'destructive'],
      ],
    );
  });

  it('Cancel never invokes the logout action and stays logged in', () => {
    let cancelled = 0;
    let loggedOut = 0;
    const dialog = buildLogoutConfirmation({
      onCancel: () => {
        cancelled += 1;
      },
      onLogout: () => {
        loggedOut += 1;
      },
    });
    dialog.buttons[0].onPress?.();
    assert.equal(cancelled, 1);
    assert.equal(loggedOut, 0);

    // HeraAlert closes the dialog before invoking Cancel, so an omitted
    // onPress is also valid cancellation behavior.
    const cancelWithoutCallback = buildLogoutConfirmation({
      onLogout: () => {
        loggedOut += 1;
      },
    });
    cancelWithoutCallback.buttons[0].onPress?.();
    assert.equal(loggedOut, 0);
  });

  it('Logout runs the existing sign-out action', async () => {
    let loggedOut = 0;
    const dialog = buildLogoutConfirmation({
      onLogout: () => {
        loggedOut += 1;
      },
    });
    dialog.buttons[1].onPress?.();
    await Promise.resolve();
    assert.equal(loggedOut, 1);
  });

  it('prevents repeated Logout taps from signing out more than once while in flight', async () => {
    let loggedOut = 0;
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const gate = createLogoutGate();
    const dialog = buildLogoutConfirmation({
      gate,
      onLogout: async () => {
        loggedOut += 1;
        await pending;
      },
    });

    dialog.buttons[1].onPress?.();
    dialog.buttons[1].onPress?.();
    dialog.buttons[1].onPress?.();

    assert.equal(gate.inFlight, true);
    assert.equal(loggedOut, 1);

    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(gate.inFlight, false);
    assert.equal(loggedOut, 1);

    // After the first logout finishes, a fresh confirmation can run again.
    const again = buildLogoutConfirmation({
      gate,
      onLogout: () => {
        loggedOut += 1;
      },
    });
    again.buttons[1].onPress?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(loggedOut, 2);
  });

  it('releases the gate if sign-out fails and never leaves an unhandled rejection', async () => {
    const gate = createLogoutGate();
    await assert.rejects(
      () =>
        gate.run(async () => {
          throw new Error('sign-out failed');
        }),
      /sign-out failed/,
    );
    assert.equal(gate.inFlight, false);

    let calls = 0;
    const dialog = buildLogoutConfirmation({
      gate,
      onLogout: async () => {
        calls += 1;
        throw new Error('sign-out failed');
      },
    });
    assert.doesNotThrow(() => dialog.buttons[1].onPress?.());
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 1);
    assert.equal(gate.inFlight, false);
  });
});
