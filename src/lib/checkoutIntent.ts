import type { PendingCheckout } from './session';

export type NavigationRouteSnapshot = {
  name?: string;
  params?: unknown;
  state?: NavigationStateSnapshot;
};

export type NavigationStateSnapshot = {
  index?: number;
  routes?: ReadonlyArray<NavigationRouteSnapshot>;
};

function activeNavigationRoute(state: unknown): {
  active: NavigationRouteSnapshot | null;
  previous: NavigationRouteSnapshot[];
} {
  let current: NavigationStateSnapshot | undefined = state as NavigationStateSnapshot | undefined;
  const visible: NavigationRouteSnapshot[] = [];
  let active: NavigationRouteSnapshot | null = null;
  let guard = 0;
  while (current && Array.isArray(current.routes) && current.routes.length > 0 && guard < 32) {
    guard += 1;
    const index =
      typeof current.index === 'number' &&
      current.index >= 0 &&
      current.index < current.routes.length
        ? current.index
        : current.routes.length - 1;
    for (const route of current.routes.slice(0, index + 1)) {
      if (route) visible.push(route);
    }
    const route = current.routes[index];
    if (!route) break;
    active = route;
    current = route.state;
  }
  const previous = visible.slice(0, -1);
  return { active, previous };
}

/**
 * True only while the signed-in customer is on Checkout or on an address screen
 * reached as part of the checkout flow. Unrelated screens must not resume checkout.
 */
export function isCheckoutFlowActive(state: unknown): boolean {
  const { active, previous } = activeNavigationRoute(state);
  if (!active) return false;
  if (active.name === 'Checkout') return true;
  if (active.name !== 'Addresses' && active.name !== 'AddressMap') return false;
  const params = active.params as { returnTo?: unknown } | null | undefined;
  if (params?.returnTo === 'Checkout') return true;
  return previous.some((route) => route.name === 'Checkout');
}

export function pendingCheckoutForSessionInvalidation(input: {
  signedIn: boolean;
  state: unknown;
  storeId: string | null;
}): PendingCheckout | null {
  if (!input.signedIn || !isCheckoutFlowActive(input.state)) return null;
  return { action: 'checkout', storeId: input.storeId };
}
