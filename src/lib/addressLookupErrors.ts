export const ADDRESS_SEARCH_NO_RESULTS_MESSAGE =
  'No matching places found in Pakistan. Try a city, area, or street name.';
export const ADDRESS_REVERSE_NO_RESULTS_MESSAGE = 'No address found for this location.';

export type AddressLookupAction = 'search' | 'reverse' | 'save';

export type AddressLookupErrorKind =
  | 'outside_pakistan'
  | 'unauthorized'
  | 'timeout'
  | 'unavailable'
  | 'network'
  | 'unknown';

export type AddressLookupFailure = {
  kind: AddressLookupErrorKind;
  message: string;
  retryable: boolean;
};

function readError(error: unknown) {
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; code?: unknown; status?: unknown };
    return {
      message: typeof record.message === 'string' ? record.message.trim() : '',
      code: typeof record.code === 'string' ? record.code.trim().toUpperCase() : '',
      status:
        typeof record.status === 'number' && Number.isFinite(record.status)
          ? record.status
          : undefined,
    };
  }
  if (typeof error === 'string') return { message: error.trim(), code: '', status: undefined };
  return { message: '', code: '', status: undefined };
}

function timeoutMessage(action: AddressLookupAction): string {
  if (action === 'search') return 'Address search timed out. Check your connection and try again.';
  if (action === 'save') {
    return 'Address verification timed out. Check your connection and try again.';
  }
  return 'Address lookup timed out. Check your connection and try again.';
}

function unavailableMessage(action: AddressLookupAction): string {
  if (action === 'search') return 'Address search is temporarily unavailable. Please try again.';
  if (action === 'save') {
    return 'Address verification is temporarily unavailable. Please try again.';
  }
  return 'Could not look up this address right now. Please try again.';
}

function networkMessage(action: AddressLookupAction): string {
  if (action === 'search') {
    return 'Could not reach Hera to search addresses. Check your connection and try again.';
  }
  if (action === 'save') {
    return 'Could not reach Hera to save this address. Check your connection and try again.';
  }
  return 'Could not reach Hera to look up this address. Check your connection and try again.';
}

export function classifyAddressLookupError(
  error: unknown,
  action: AddressLookupAction = 'search',
): AddressLookupFailure {
  const { message, code, status } = readError(error);
  const lower = message.toLowerCase();

  if (
    lower.includes('within pakistan') ||
    lower.includes('only supported in pakistan') ||
    lower.includes('only available in pakistan')
  ) {
    return {
      kind: 'outside_pakistan',
      message: 'Delivery locations must be within Pakistan.',
      retryable: false,
    };
  }

  if (
    status === 401 ||
    code === 'UNAUTHORIZED' ||
    code === 'AUTH_REQUIRED' ||
    lower.includes('sign in required')
  ) {
    return {
      kind: 'unauthorized',
      message: message || 'Sign in required. Please sign in again.',
      retryable: true,
    };
  }

  const timedOut =
    code === 'GEOCODER_TIMEOUT' ||
    status === 504 ||
    /timed?\s*out|timeout/i.test(message);
  if (timedOut) {
    return { kind: 'timeout', message: timeoutMessage(action), retryable: true };
  }

  const unavailable =
    code === 'GEOCODER_UNAVAILABLE' ||
    status === 502 ||
    status === 503 ||
    (status !== undefined && status >= 500);
  if (unavailable) {
    return { kind: 'unavailable', message: unavailableMessage(action), retryable: true };
  }

  if (/network request failed|failed to connect|network error|offline|fetch failed/i.test(message)) {
    return { kind: 'network', message: networkMessage(action), retryable: true };
  }

  const fallback =
    action === 'search'
      ? 'Could not search addresses. Please try again.'
      : action === 'save'
        ? 'Could not save address. Please try again.'
        : 'Could not look up this location. Please try again.';
  return { kind: 'unknown', message: message || fallback, retryable: true };
}
