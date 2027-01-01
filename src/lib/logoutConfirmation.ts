export const LOGOUT_CONFIRM_TITLE = 'Are you sure you want to logout?';
export const LOGOUT_CONFIRM_MESSAGE = 'You will need to sign in again to access your account.';
export const LOGOUT_CANCEL_LABEL = 'Cancel';
export const LOGOUT_CONFIRM_LABEL = 'Logout';

export type LogoutConfirmButton = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type LogoutConfirmDialog = {
  title: string;
  message: string;
  buttons: LogoutConfirmButton[];
};

export type LogoutGate = {
  readonly inFlight: boolean;
  run(action: () => void | Promise<void>): Promise<boolean>;
};

/** Ensures repeated taps on Logout cannot run sign-out more than once at a time. */
export function createLogoutGate(): LogoutGate {
  let inFlight = false;
  return {
    get inFlight() {
      return inFlight;
    },
    async run(action) {
      if (inFlight) return false;
      inFlight = true;
      try {
        await action();
        return true;
      } finally {
        inFlight = false;
      }
    },
  };
}

export function buildLogoutConfirmation(options: {
  onLogout: () => void | Promise<void>;
  onCancel?: () => void;
  gate?: LogoutGate;
}): LogoutConfirmDialog {
  const gate = options.gate ?? createLogoutGate();
  return {
    title: LOGOUT_CONFIRM_TITLE,
    message: LOGOUT_CONFIRM_MESSAGE,
    buttons: [
      {
        text: LOGOUT_CANCEL_LABEL,
        style: 'cancel',
        onPress: options.onCancel,
      },
      {
        text: LOGOUT_CONFIRM_LABEL,
        style: 'destructive',
        onPress: () => {
          void gate.run(options.onLogout).catch(() => undefined);
        },
      },
    ],
  };
}
