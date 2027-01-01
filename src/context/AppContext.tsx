import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import {
  DEFAULT_MOBILE_CONFIG,
  DELIVERY_OPTIONS as FALLBACK_DELIVERY,
  PAYMENT_METHODS as FALLBACK_PAYMENTS,
} from '../data/dummy';
import {
  addFavorite,
  clearCustomerSession,
  createAddress,
  deleteAddress,
  hasCustomerSession,
  loadCatalog,
  loadMobileConfig,
  loadMyAddresses,
  loadMyFavorites,
  loadMyOrders,
  loadNearbyStores,
  loadNotifications,
  loadProduct,
  loadProfile,
  loadStore,
  loadStores,
  loadSystemCurrency,
  loginCustomer,
  persistCustomerSession,
  completeSubscriptionRefill,
  placeCheckout,
  planCheckout,
  registerCustomer,
  removeFavorite,
  restoreCustomerSession,
  setSessionInvalidatedListener,
  simulateCardPayment,
  updateAddress,
  updateCustomerProfile,
  type ProfileUpdateInput,
  validatePromo,
  type AuthCredentials,
  type AuthSession,
  type ChargeQuote,
  type ProfileUser,
  type RegisterCustomerInput,
} from '../lib/api';
import {
  getCurrencyConfig,
  hydrateCurrencyFromCache,
  setAppCurrency,
  subscribeCurrency,
} from '../lib/currency';
import type { CurrencyCode } from '../types';
import {
  cardMethodFromPayment,
  isCodPaymentLabel,
  isPlaceholderAddressId,
  isSimulatedCardPayment,
} from '../lib/customerCleanup';
import { clearPersistedCart, loadPersistedCart, persistCart } from '../lib/cartStorage';
import { loadPendingRefillId, savePendingRefillId } from '../lib/pendingRefill';
import { startCustomerPushSession, stopCustomerPushSession } from '../lib/pushNotifications';
import {
  checkoutItemsFingerprint,
  remapSelectedCartToStoreCatalog,
} from '../lib/checkoutStore';
import {
  cartSkuRequirementsSignature,
  computeSelectedCartTotals,
  getCartSelectionSummary,
  getSelectedCartItems,
  getSelectedCartSkuRequirements,
  removePurchasedCartItems,
  setAllCartItemsSelected as applySelectionToAllCartItems,
  toggleCartItemSelection,
} from '../lib/cartSelection';
import { isAddressComplete, missingAddressFields } from '../lib/addressComplete';
import {
  formatCheckoutContactError,
  hasCheckoutContactErrors,
  resolveCheckoutContact,
  validateCheckoutContact,
} from '../lib/checkoutContact';
import {
  buildCardPaymentFingerprint,
  newCardPaymentIdempotencyKey,
  shouldReusePendingCardPayment,
  type PendingCardPayment,
} from '../lib/paymentRetry';
import {
  loadPendingCheckout,
  loadStoredStoreId,
  savePendingCheckout,
  savePendingPhoto,
  saveStoredStoreId,
  type PendingCheckout,
} from '../lib/session';
import { pendingCheckoutForSessionInvalidation } from '../lib/checkoutIntent';
import { createSharedRequestRunner, type SharedRequestRunner } from '../lib/requestDedup';
import {
  buildNearbyRequestKey,
  cartItemsSignature,
  resolveCartQuoteState,
} from '../lib/requestKeys';
import {
  addressRefreshKey,
  catalogStoreCacheKey,
  pickStoreForAddress,
  storeDeliveryBlockReason,
  storeQueryForAddress,
} from '../lib/storeDelivery';
import { navigationRef } from '../navigation/router';
import type {
  Address,
  AddressInput,
  CartItem,
  CheckoutPlanStore,
  DeliveryOption,
  MobileConfig,
  NearbyStoreOption,
  Order,
  PaymentMethod,
  Pharmacy,
  Product,
  PromoInfo,
} from '../types';

export type AuthStatus = 'unknown' | 'signedOut' | 'signedIn';

class CatalogRefreshSuperseded extends Error {}

type CheckoutPlan = {
  split: boolean;
  stores: CheckoutPlanStore[];
  combinedTotal: number;
  message: string | null;
};

type AppContextValue = {
  authStatus: AuthStatus;
  /** Derived from a signed-in customer session (remote account-settings compatibility). */
  isAuthenticated: boolean;
  signIn: (input: AuthCredentials) => Promise<void>;
  signUp: (
    input: RegisterCustomerInput,
  ) => Promise<{ status: 'session' } | { status: 'verify'; email: string }>;
  completeEmailVerification: (session: AuthSession) => Promise<void>;
  signOut: () => Promise<void>;
  products: Product[];
  stores: Pharmacy[];
  selectedStoreId: string | null;
  selectedStore: Pharmacy | null;
  setSelectedStoreId: (id: string) => void;
  /** Awaitable store switch that remaps checked cart SKUs onto the selected pharmacy catalog. */
  selectStoreForCheckout: (id: string) => Promise<{ remapped: CartItem[]; products: Product[] }>;
  /** Prefer a pharmacy for checkout without remapping multi-store cart lines. */
  preferCheckoutStoreId: (id: string) => void;
  catalogStatus: 'loading' | 'ready' | 'error';
  catalogError: string;
  user: ProfileUser | null;
  updateProfile: (input: ProfileUpdateInput) => Promise<ProfileUser>;
  orderCount: number;
  quote: ChargeQuote | null;
  cart: CartItem[];
  favorites: string[];
  favoritesStatus: 'idle' | 'loading' | 'ready' | 'error';
  favoritesError: string;
  promoApplied: boolean;
  activePromo: PromoInfo | null;
  mobileConfig: MobileConfig;
  addresses: Address[];
  deliveryOptions: DeliveryOption[];
  paymentMethods: PaymentMethod[];
  selectedAddressId: string;
  selectedDeliveryId: 'standard' | 'express' | 'pickup';
  selectedPaymentId: string;
  prescriptionNumber: string | null;
  quoteError: string;
  lastOrder: Order | null;
  unreadNotificationCount: number;
  refreshUnreadNotifications: (knownCount?: number) => Promise<number>;
  /** Admin-controlled display currency (PKR/USD). Amounts are not converted. */
  currencyCode: CurrencyCode;
  /** Total quantity of all cart lines (drives the cart tab badge). */
  cartCount: number;
  /** Total quantity of checked cart lines only. */
  selectedCartCount: number;
  /** Number of checked cart lines. */
  selectedCartLineCount: number;
  allCartItemsSelected: boolean;
  toggleCartItemSelected: (productId: string) => void;
  setAllCartItemsSelected: (selected: boolean) => void;
  subtotal: number;
  discount: number;
  total: number;
  storeSwitchMessage: string;
  pendingCheckout: PendingCheckout | null;
  beginCheckout: () => 'checkout' | 'auth';
  clearPendingCheckout: () => void;
  nearbyStores: NearbyStoreOption[];
  nearbyMessage: string | null;
  nearbyLoading: boolean;
  nearbyStatus: 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';
  refreshNearbyStores: (options?: { force?: boolean }) => Promise<void>;
  checkoutPlan: CheckoutPlan | null;
  refreshCheckoutPlan: () => Promise<void>;
  confirmSplit: boolean;
  setConfirmSplit: (value: boolean) => void;
  pickupName: string;
  pickupPhone: string;
  setPickupName: (value: string) => void;
  setPickupPhone: (value: string) => void;
  getProduct: (productId: string) => Product | undefined;
  /** Keep product metadata for cart lines across store catalog switches. */
  rememberProducts: (rows: Product[]) => void;
  refreshCatalog: (options?: { force?: boolean }) => Promise<void>;
  addToCart: (productId: string, quantity?: number) => void;
  /** Add using a concrete product (store browse) without requiring it in the active catalog. */
  addProductToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  refreshFavorites: () => Promise<string[]>;
  toggleFavorite: (productId: string) => Promise<void>;
  applyPromo: (code: string) => Promise<boolean>;
  clearPromo: () => void;
  setSelectedAddressId: (id: string) => void;
  setSelectedDeliveryId: (id: 'standard' | 'express' | 'pickup') => void;
  setSelectedPaymentId: (id: string) => void;
  setPrescriptionNumber: (number: string | null) => void;
  replaceCart: (items: CartItem[]) => void;
  refreshAddresses: () => Promise<Address[]>;
  addAddress: (input: AddressInput) => Promise<Address>;
  editAddress: (id: string, input: Partial<AddressInput>) => Promise<Address>;
  removeAddress: (id: string) => Promise<void>;
  setDefaultAddress: (id: string) => Promise<Address>;
  placeOrder: (cardDetails?: {
    cardholderName: string;
    cardNumber: string;
    expiry: string;
    cvv: string;
  }) => Promise<Order>;
  updateLastOrderProgress: (distanceKm: number, etaMinutes: number, completedSteps: number) => void;
};

const AppContext = createContext<AppContextValue | null>(null);

const CATALOG_FRESHNESS_MS = 5_000;
const CURRENCY_FRESHNESS_MS = 60_000;
const CURRENCY_POLL_INTERVAL_MS = 5 * 60_000;
const UNREAD_FRESHNESS_MS = 3_000;
const NEARBY_FRESHNESS_MS = 10_000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authStatus, setAuthStatusState] = useState<AuthStatus>('unknown');
  const authStatusRef = useRef<AuthStatus>('unknown');
  const setAuthStatus = useCallback((next: AuthStatus) => {
    authStatusRef.current = next;
    setAuthStatusState(next);
  }, []);
  const [products, setProducts] = useState<Product[]>([]);
  /** Survives focused-catalog switches so multi-store cart lines stay visible. */
  const [productById, setProductById] = useState<Record<string, Product>>({});
  const productByIdRef = useRef<Record<string, Product>>({});
  const [stores, setStores] = useState<Pharmacy[]>([]);
  const [selectedStoreId, setSelectedStoreIdState] = useState<string | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [catalogError, setCatalogError] = useState('');
  const [user, setUser] = useState<ProfileUser | null>(null);
  const [orderCount, setOrderCount] = useState(0);
  const [quoteState, setQuoteState] = useState<{ signature: string; quote: ChargeQuote } | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritesStatus, setFavoritesStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [favoritesError, setFavoritesError] = useState('');
  const [activePromo, setActivePromo] = useState<PromoInfo | null>(null);
  const pendingCardPaymentRef = useRef<PendingCardPayment | null>(null);
  const placeOrderInFlightRef = useRef(false);
  const checkoutIdempotencyRef = useRef<string | null>(null);
  const nearbyRequestId = useRef(0);
  const [mobileConfig, setMobileConfig] = useState<MobileConfig>(DEFAULT_MOBILE_CONFIG);
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>(() => getCurrencyConfig().code);
  // Never seed signed-in address state with dummy a1/a2 NYC fallbacks.
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<'standard' | 'express' | 'pickup'>('express');
  const [prescriptionNumber, setPrescriptionNumber] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [storeSwitchMessage, setStoreSwitchMessage] = useState('');
  const [selectedPaymentId, setSelectedPaymentId] = useState(FALLBACK_PAYMENTS[0]?.id ?? 'cod');
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [pendingCheckout, setPendingCheckout] = useState<PendingCheckout | null>(null);
  const [checkoutPlanState, setCheckoutPlanState] = useState<{
    signature: string;
    plan: CheckoutPlan;
  } | null>(null);
  const [confirmSplit, setConfirmSplit] = useState(false);
  const [nearbyStores, setNearbyStores] = useState<NearbyStoreOption[]>([]);
  const [nearbyMessage, setNearbyMessage] = useState<string | null>(null);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  // Address key that the current nearby result belongs to. A result from a
  // previous/edited address is never treated as valid coverage.
  const [nearbyCoverageKey, setNearbyCoverageKey] = useState('');
  const [pickupName, setPickupName] = useState('');
  const [pickupPhone, setPickupPhone] = useState('');
  const selectedStore = stores.find((store) => store.id === selectedStoreId) ?? null;
  const selectedAddress = addresses.find((item) => item.id === selectedAddressId) ?? null;
  const selectedAddressKey = addressRefreshKey(selectedAddress);

  // Latest-value refs keep long-lived callbacks/effects stable (no dependency churn
  // from product/cart array identity changes while their contents are unchanged).
  const cartRef = useRef<CartItem[]>([]);
  const productsRef = useRef<Product[]>([]);
  const storesRef = useRef<Pharmacy[]>([]);
  const catalogTaskIdRef = useRef(0);
  const catalogForceNonceRef = useRef(0);
  const storeSelectionTokenRef = useRef(0);
  const activeStoreSelectionRef = useRef<number | null>(null);
  const selectedStoreIdRef = useRef<string | null>(null);
  const addressesRef = useRef<Address[]>([]);
  const selectedAddressIdRef = useRef('');
  const eligibilityAddressKeyRef = useRef('');
  const addressRefreshTriggeredKeyRef = useRef('');
  const selectedDeliveryIdRef = useRef<'standard' | 'express' | 'pickup'>('express');
  const unreadCountRef = useRef(0);
  const hydratingProductIdsRef = useRef<Set<string>>(new Set());
  const nearbyLastKeyRef = useRef('');
  const quotedAddressKeyRef = useRef('');
  const mobileConfigRef = useRef<MobileConfig>(DEFAULT_MOBILE_CONFIG);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const requestRunnersRef = useRef<{
    catalog: SharedRequestRunner;
    currency: SharedRequestRunner;
    unread: SharedRequestRunner;
    nearby: SharedRequestRunner;
  } | null>(null);
  if (!requestRunnersRef.current) {
    requestRunnersRef.current = {
      catalog: createSharedRequestRunner(),
      currency: createSharedRequestRunner(),
      unread: createSharedRequestRunner(),
      nearby: createSharedRequestRunner(),
    };
  }
  const runners = requestRunnersRef.current;

  cartRef.current = cart;
  productsRef.current = products;
  storesRef.current = stores;
  selectedStoreIdRef.current = selectedStoreId;
  addressesRef.current = addresses;
  selectedAddressIdRef.current = selectedAddressId;
  selectedDeliveryIdRef.current = selectedDeliveryId;
  mobileConfigRef.current = mobileConfig;

  const selectedCartItems = useMemo(() => getSelectedCartItems(cart), [cart]);
  const cartSelectionSummary = useMemo(() => getCartSelectionSummary(cart), [cart]);
  const selectedCartCount = cartSelectionSummary.selectedQuantity;
  const selectedCartLineCount = cartSelectionSummary.selectedLines;
  const allCartItemsSelected = cartSelectionSummary.allSelected;
  const selectedCartSignature = useMemo(
    () => cartItemsSignature(selectedCartItems),
    [selectedCartItems],
  );
  // Quotes and plans are only valid for the exact checked selection that requested them.
  const quote =
    quoteState && quoteState.signature === selectedCartSignature ? quoteState.quote : null;
  const checkoutPlan =
    checkoutPlanState && checkoutPlanState.signature === selectedCartSignature
      ? checkoutPlanState.plan
      : null;
  const selectedSkuRequirements = useMemo(
    () =>
      getSelectedCartSkuRequirements(
        cart,
        (productId) =>
          (productById[productId] ?? products.find((entry) => entry.id === productId))?.sku,
      ),
    [cart, productById, products],
  );
  const selectedSkuKey = useMemo(
    () => cartSkuRequirementsSignature(selectedSkuRequirements),
    [selectedSkuRequirements],
  );

  const applyUnreadCount = useCallback((count: number) => {
    unreadCountRef.current = count;
    setUnreadNotificationCount(count);
  }, []);

  const refreshSystemCurrency = useCallback(async () => {
    try {
      const result = await runners.currency.run(
        'system-currency',
        async () => {
          const payload = await loadSystemCurrency();
          setAppCurrency(payload.currency, { fromServer: true });
          return payload.currency;
        },
        { maxAgeMs: CURRENCY_FRESHNESS_MS },
      );
      if (!result.executed) {
        // Re-apply a recent server value so it stays authoritative after a mobile-config refresh.
        setAppCurrency(result.value, { fromServer: true });
      }
    } catch {
      // Keep last known / cached value when offline.
    }
  }, [runners]);

  const deliveryOptions = mobileConfig.deliveryOptions?.length
    ? mobileConfig.deliveryOptions
    : FALLBACK_DELIVERY;
  const paymentMethods = mobileConfig.paymentMethods?.length
    ? mobileConfig.paymentMethods
    : FALLBACK_PAYMENTS;
  const promoApplied = Boolean(activePromo);

  const nearbyStatus = useMemo(() => {
    if (selectedDeliveryId === 'pickup') return 'idle' as const;
    if (!selectedAddressId) return 'idle' as const;
    if (nearbyLoading) return 'loading' as const;
    if (nearbyCoverageKey !== `${selectedDeliveryId}|${selectedAddressKey}|${selectedSkuKey}`) {
      return 'idle' as const;
    }
    if (nearbyStores.length > 0) return 'ready' as const;
    if (nearbyMessage && /could not|try again|failed/i.test(nearbyMessage)) return 'error' as const;
    if (nearbyMessage) return 'unavailable' as const;
    return 'idle' as const;
  }, [
    selectedDeliveryId,
    selectedAddressId,
    selectedAddressKey,
    selectedSkuKey,
    nearbyCoverageKey,
    nearbyLoading,
    nearbyStores.length,
    nearbyMessage,
  ]);

  const bootstrapAuthenticatedSession = useCallback(async (sessionUser?: ProfileUser | null) => {
    catalogTaskIdRef.current += 1;
    setCatalogStatus('loading');
    setCatalogError('');
    try {
      const nextUser = sessionUser ?? (await loadProfile());

      if (nextUser.role !== 'CUSTOMER') {
        await clearCustomerSession();
        setUser(null);
        setAuthStatus('signedOut');
        throw new Error('This app is for customer accounts only. Sign in with a customer account.');
      }

      if (nextUser) setUser(nextUser);

      let notificationsLoaded = false;
      const [nextOrders, mobile, nextAddresses, notifications, nextFavorites] =
        await Promise.all([
          loadMyOrders().catch(() => []),
          loadMobileConfig().catch(() => null),
          // Failed address load must not invent saved addresses for signed-in users.
          loadMyAddresses().catch(() => [] as Address[]),
          loadNotifications()
            .then((payload) => {
              notificationsLoaded = true;
              return payload;
            })
            .catch(() => ({ unreadCount: 0, notifications: [] })),
          loadMyFavorites()
            .then((payload) => {
              setFavoritesStatus('ready');
              setFavoritesError('');
              return payload.productIds ?? [];
            })
            .catch((error: unknown) => {
              setFavoritesStatus('error');
              setFavoritesError(
                error instanceof Error ? error.message : 'Could not load favorites',
              );
              return [] as string[];
            }),
        ]);
      if (!hasCustomerSession()) {
        throw new Error('Customer session expired. Please sign in again.');
      }
      setFavorites(nextFavorites);
      const realAddresses = nextAddresses.filter((item) => !isPlaceholderAddressId(item.id));
      const currentSelectedAddressId = selectedAddressIdRef.current;
      const selectedAddressIdForBootstrap = realAddresses.some(
        (item) => item.id === currentSelectedAddressId,
      )
        ? currentSelectedAddressId
        : realAddresses[0]?.id ?? '';
      const selectedAddressForBootstrap =
        realAddresses.find((item) => item.id === selectedAddressIdForBootstrap) ?? null;
      addressesRef.current = realAddresses;
      selectedAddressIdRef.current = selectedAddressIdForBootstrap;
      setAddresses(realAddresses);
      setSelectedAddressId(selectedAddressIdForBootstrap);
      eligibilityAddressKeyRef.current = addressRefreshKey(selectedAddressForBootstrap);
      addressRefreshTriggeredKeyRef.current = addressRefreshKey(selectedAddressForBootstrap);
      // Store eligibility must be evaluated against the selected delivery address.
      const nextStores = await loadStores(
        storeQueryForAddress(selectedAddressForBootstrap),
      ).catch(() => [] as Pharmacy[]);
      storesRef.current = nextStores;
      setStores(nextStores);
      const storedStoreId = await loadStoredStoreId().catch(() => null);
      const bootstrapRadiusKm =
        mobile?.config?.deliveryRadiusKm ?? mobileConfigRef.current.deliveryRadiusKm;
      const firstStoreId = pickStoreForAddress(nextStores, {
        currentId: null,
        preferredId: storedStoreId,
        deliveryRadiusKm: bootstrapRadiusKm,
      });
      selectedStoreIdRef.current = firstStoreId;
      setSelectedStoreIdState(firstStoreId);
      if (firstStoreId) void saveStoredStoreId(firstStoreId);
      else void saveStoredStoreId(null);
      // Catalog/network failures must not wipe a valid restored session.
      let catalogLoaded = false;
      const nextProducts = await loadCatalog(
        firstStoreId ? { storeId: firstStoreId } : undefined,
      )
        .then((rows) => {
          catalogLoaded = true;
          return rows;
        })
        .catch(() => [] as Product[]);
      if (catalogLoaded) {
        runners.catalog.markCompleted(
          catalogStoreCacheKey(firstStoreId, selectedAddressForBootstrap),
        );
      }
      setProducts(nextProducts);
      if (nextProducts.length) {
        const nextMap = { ...productByIdRef.current };
        for (const product of nextProducts) nextMap[product.id] = product;
        productByIdRef.current = nextMap;
        setProductById(nextMap);
      }
      if (!nextProducts.length) {
        const selectedMeta = firstStoreId
          ? nextStores.find((store) => store.id === firstStoreId)
          : null;
        setCatalogError(
          selectedMeta && selectedMeta.orderEligible === false
            ? selectedMeta.orderEligibilityReason ||
                'This store is not accepting orders right now.'
            : 'Could not load medicines. Pull to refresh or check your connection.',
        );
      }
      setOrderCount(nextOrders.length);
      applyUnreadCount(notifications.unreadCount ?? 0);
      if (notificationsLoaded) runners.unread.markCompleted('unread');
      void startCustomerPushSession().catch(() => undefined);
      if (mobile) {
        setAppCurrency(
          mobile.config.currencyConfig ??
            mobile.config.currencyCode ??
            mobile.config.currency ??
            'PKR',
          { fromServer: true },
        );
        mobileConfigRef.current = mobile.config;
        setMobileConfig(mobile.config);
        const nextPayments = mobile.config.paymentMethods?.length
          ? mobile.config.paymentMethods
          : FALLBACK_PAYMENTS;
        setSelectedPaymentId((prev) => {
          if (nextPayments.some((method) => method.id === prev)) return prev;
          const cod = nextPayments.find((method) => method.type === 'cod' || method.id === 'cod');
          return cod?.id ?? nextPayments[0].id;
        });
        const nextDelivery =
          mobile.config.deliveryOptions?.find((option) => option.highlighted)?.id ??
          mobile.config.deliveryOptions?.[0]?.id ??
          'express';
        // Keep Store Pickup selected across sign-in/session resume so its contact
        // fields and store choice are not silently reset to a delivery option.
        setSelectedDeliveryId((previous) => {
          const options = mobile.config.deliveryOptions ?? [];
          if (previous === 'pickup' && options.some((option) => option.id === 'pickup')) {
            return previous;
          }
          return nextDelivery;
        });
      }
      await refreshSystemCurrency();
      setCatalogRevision((revision) => revision + 1);
      setCatalogStatus('ready');
      setAuthStatus('signedIn');
      // FCM token register is best-effort; inbox/Activity Center remains primary.
      void import('@/lib/pushNotifications').then(({ bootstrapCustomerPush }) =>
        bootstrapCustomerPush().catch(() => undefined),
      );
    } catch (error: unknown) {
      setCatalogStatus('error');
      setCatalogError(error instanceof Error ? error.message : 'Could not load medicines');
      throw error;
    }
  }, [applyUnreadCount, refreshSystemCurrency, runners]);

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const restored = await restoreCustomerSession();
        if (cancelled) return;
        if (!restored || !hasCustomerSession()) {
          setAuthStatus('signedOut');
          setCatalogStatus('ready');
          return;
        }

        await bootstrapAuthenticatedSession();
      } catch (error: unknown) {
        if (cancelled) return;
        const status =
          typeof error === 'object' && error !== null && 'status' in error
            ? Number((error as { status?: number }).status)
            : undefined;
        if (status === 401) {
          await clearCustomerSession();
          setUser(null);
          setAuthStatus('signedOut');
          return;
        }
        // Keep Keychain session on transient bootstrap failures (catalog/network).
        if (hasCustomerSession()) {
          setAuthStatus('signedIn');
          setCatalogStatus('error');
          setCatalogError(
            error instanceof Error ? error.message : 'Could not finish loading your session',
          );
          return;
        }
        setUser(null);
        setAuthStatus('signedOut');
      }
    };

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [bootstrapAuthenticatedSession]);

  const signIn = useCallback(
    async (input: AuthCredentials) => {
      const session = await loginCustomer(input);
      if (session.user.role !== 'CUSTOMER') {
        await clearCustomerSession();
        setUser(null);
        setAuthStatus('signedOut');
        throw new Error('This app is for customer accounts only. Sign in with a customer account.');
      }
      try {
        await persistCustomerSession(session.token);
        setUser(session.user);
        await bootstrapAuthenticatedSession(session.user);
      } catch (error) {
        await clearCustomerSession();
        setUser(null);
        setAuthStatus('signedOut');
        throw error;
      }
    },
    [bootstrapAuthenticatedSession],
  );

  const completeEmailVerification = useCallback(
    async (session: AuthSession) => {
      if (session.user.role !== 'CUSTOMER') {
        throw new Error('Use the customer sign-up form for shopper accounts.');
      }
      await persistCustomerSession(session.token);
      setUser(session.user);
      await bootstrapAuthenticatedSession(session.user);
    },
    [bootstrapAuthenticatedSession],
  );

  const signUp = useCallback(
    async (input: RegisterCustomerInput) => {
      const result = await registerCustomer(input);
      if (result.kind === 'verify') {
        return { status: 'verify' as const, email: result.email };
      }
      const session = result.session;
      if (session.user.role !== 'CUSTOMER') {
        await clearCustomerSession();
        setUser(null);
        setAuthStatus('signedOut');
        throw new Error('Use the customer sign-up form for shopper accounts.');
      }
      try {
        await completeEmailVerification(session);
        return { status: 'session' as const };
      } catch (error) {
        await clearCustomerSession();
        setUser(null);
        setAuthStatus('signedOut');
        throw error;
      }
    },
    [bootstrapAuthenticatedSession, completeEmailVerification],
  );

  const signOut = useCallback(async () => {
    const previousUserId = user?.id;
    await stopCustomerPushSession().catch(() => undefined);
    await clearCustomerSession();
    await clearPersistedCart();
    setPendingCheckout(null);
    void savePendingCheckout(null);
    await savePendingPhoto(null);
    if (previousUserId) {
      void import('@/lib/offlineScanner').then(({ clearAccountOfflineData }) =>
        clearAccountOfflineData(previousUserId),
      );
    }
    setAuthStatus('signedOut');
    setUser(null);
    setProducts([]);
    setProductById({});
    setStores([]);
    storesRef.current = [];
    catalogTaskIdRef.current += 1;
    setSelectedStoreIdState(null);
    selectedStoreIdRef.current = null;
    eligibilityAddressKeyRef.current = '';
    productsRef.current = [];
    void saveStoredStoreId(null);
    setOrderCount(0);
    setQuoteState(null);
    setCart([]);
    cartRef.current = [];
    setFavorites([]);
    setFavoritesStatus('idle');
    setFavoritesError('');
    pendingCardPaymentRef.current = null;
    setActivePromo(null);
    mobileConfigRef.current = DEFAULT_MOBILE_CONFIG;
    setMobileConfig(DEFAULT_MOBILE_CONFIG);
    setAddresses([]);
    addressesRef.current = [];
    setSelectedAddressId('');
    selectedAddressIdRef.current = '';
    eligibilityAddressKeyRef.current = '';
    addressRefreshTriggeredKeyRef.current = '';
    setSelectedDeliveryId('express');
    selectedDeliveryIdRef.current = 'express';
    setPrescriptionNumber(null);
    setQuoteError('');
    setStoreSwitchMessage('');
    setSelectedPaymentId(FALLBACK_PAYMENTS[0]?.id ?? 'cod');
    setLastOrder(null);
    applyUnreadCount(0);
    runners.catalog.clearCompleted();
    runners.unread.clearCompleted();
    runners.nearby.clearCompleted();
    setCatalogStatus('ready');
    setCatalogError('');
    setCheckoutPlanState(null);
    setConfirmSplit(false);
    setPickupName('');
    setPickupPhone('');
    setNearbyStores([]);
    setNearbyMessage(null);
    setNearbyLoading(false);
    setNearbyCoverageKey('');
  }, [applyUnreadCount, runners, user?.id]);

  const refreshUnreadNotifications = useCallback(async (knownCount?: number) => {
    if (typeof knownCount === 'number') {
      applyUnreadCount(knownCount);
      runners.unread.markCompleted('unread');
      return knownCount;
    }
    if (!hasCustomerSession()) {
      applyUnreadCount(0);
      return 0;
    }
    try {
      const result = await runners.unread.run(
        'unread',
        async () => {
          const payload = await loadNotifications();
          const count = payload.unreadCount ?? 0;
          applyUnreadCount(count);
          return count;
        },
        { maxAgeMs: UNREAD_FRESHNESS_MS },
      );
      return result.executed ? result.value : unreadCountRef.current;
    } catch {
      // Keep last known count; home will retry on next focus.
      return unreadCountRef.current;
    }
  }, [applyUnreadCount, runners]);

  const [cartReady, setCartReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadPersistedCart(), loadPendingCheckout()]).then(([items, pending]) => {
      if (cancelled) return;
      if (items.length) setCart(items);
      if (pending) setPendingCheckout(pending);
      // Mark ready in the same turn as restored cart so the persist effect
      // does not write [] and wipe Keychain before hydration completes.
      setCartReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Skip until Keychain restore finishes; otherwise mount-time cart=[] clears storage.
    if (!cartReady) return;
    void persistCart(cart);
  }, [cart, cartReady]);

  useEffect(() => {
    const unsubscribe = subscribeCurrency(() => setCurrencyCode(getCurrencyConfig().code));
    return () => { unsubscribe(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | null = null;
    const stopPolling = () => {
      if (interval !== null) {
        clearInterval(interval);
        interval = null;
      }
    };
    const startPolling = () => {
      if (interval !== null) return;
      interval = setInterval(() => {
        void refreshSystemCurrency();
      }, CURRENCY_POLL_INTERVAL_MS);
    };
    void (async () => {
      await hydrateCurrencyFromCache();
      if (cancelled) return;
      await refreshSystemCurrency();
    })();
    if (AppState.currentState !== 'background') startPolling();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        startPolling();
        void refreshSystemCurrency();
        if (hasCustomerSession()) {
          void refreshUnreadNotifications();
          void startCustomerPushSession().catch(() => undefined);
        }
      } else {
        stopPolling();
      }
    });
    return () => {
      cancelled = true;
      stopPolling();
      sub.remove();
    };
  }, [refreshSystemCurrency, refreshUnreadNotifications]);

  const rememberProducts = useCallback((rows: Product[]) => {
    if (!rows.length) return;
    setProductById((prev) => {
      const next = { ...prev };
      for (const product of rows) next[product.id] = product;
      productByIdRef.current = next;
      return next;
    });
  }, []);

  const getProduct = useCallback(
    (productId: string) => productById[productId] ?? products.find((product) => product.id === productId),
    [productById, products],
  );

  const hydrateCartProducts = useCallback(
    async (items: CartItem[]) => {
      const known = productByIdRef.current;
      const missing = items
        .map((item) => item.productId)
        .filter(
          (productId) => !known[productId] && !hydratingProductIdsRef.current.has(productId),
        );
      if (!missing.length) return;
      for (const productId of missing) hydratingProductIdsRef.current.add(productId);
      try {
        const fetched = await Promise.all(
          missing.map((productId) => loadProduct(productId).catch(() => null)),
        );
        const rows = fetched.filter((product): product is Product => Boolean(product));
        if (rows.length) rememberProducts(rows);
      } finally {
        for (const productId of missing) hydratingProductIdsRef.current.delete(productId);
      }
    },
    [rememberProducts],
  );

  useEffect(() => {
    if (!cart.length) return;
    void hydrateCartProducts(cart);
  }, [cart, hydrateCartProducts]);

  const refreshCatalog = useCallback(async (options?: { force?: boolean }) => {
    const requestedStoreId = selectedStoreIdRef.current;
    const requestedAddress =
      addressesRef.current.find((item) => item.id === selectedAddressIdRef.current) ?? null;
    // Address-triggered refreshes must never be satisfied by a cached result
    // from an earlier visit to the same address (state currently reflects the
    // previous address) and must not join a task that is being superseded.
    const forceKey =
      options?.force === true ? `|force:${++catalogForceNonceRef.current}` : '';
    try {
      await runners.catalog.run(
        `${catalogStoreCacheKey(requestedStoreId, requestedAddress)}${forceKey}`,
        async () => {
          const requestId = ++catalogTaskIdRef.current;
          const ensureCurrent = () => {
            if (requestId !== catalogTaskIdRef.current) throw new CatalogRefreshSuperseded();
          };
          try {
            const nextAddresses = await loadMyAddresses().catch(() => null);
            ensureCurrent();
            if (nextAddresses) {
              const realAddresses = nextAddresses.filter(
                (item) => !isPlaceholderAddressId(item.id),
              );
              const currentSelected = selectedAddressIdRef.current;
              const nextSelectedId = realAddresses.some((item) => item.id === currentSelected)
                ? currentSelected
                : realAddresses[0]?.id ?? '';
              addressesRef.current = realAddresses;
              selectedAddressIdRef.current = nextSelectedId;
              setAddresses(realAddresses);
              setSelectedAddressId(nextSelectedId);
            }
            const selectedAddress =
              addressesRef.current.find((item) => item.id === selectedAddressIdRef.current) ?? null;
            const [nextStores, nextOrders, mobile] = await Promise.all([
              loadStores(storeQueryForAddress(selectedAddress)).catch(
                () => [] as Pharmacy[],
              ),
              loadMyOrders().catch(() => [] as Awaited<ReturnType<typeof loadMyOrders>>),
              loadMobileConfig().catch(() => null),
            ]);
            ensureCurrent();
            storesRef.current = nextStores;
            eligibilityAddressKeyRef.current = addressRefreshKey(selectedAddress);
            setStores(nextStores);
            const currentSelection = selectedStoreIdRef.current;
            const refreshRadiusKm =
              mobile?.config?.deliveryRadiusKm ?? mobileConfigRef.current.deliveryRadiusKm;
            const storeId = pickStoreForAddress(nextStores, {
              currentId: currentSelection,
              preferredId: requestedStoreId,
              deliveryRadiusKm: refreshRadiusKm,
            });
            // Out-of-range/undeliverable stores are never kept selected for checkout.
            if (storeId !== currentSelection) {
              // An address-triggered auto-selection supersedes any in-flight manual switch.
              storeSelectionTokenRef.current += 1;
              activeStoreSelectionRef.current = null;
              selectedStoreIdRef.current = storeId;
              setSelectedStoreIdState(storeId);
              if (storeId) void saveStoredStoreId(storeId);
              else void saveStoredStoreId(null);
            }
            const nextProducts = await loadCatalog(storeId ? { storeId } : undefined);
            ensureCurrent();
            setProducts(nextProducts);
            rememberProducts(nextProducts);
            setOrderCount(nextOrders.length);
            if (mobile) {
              setAppCurrency(
                mobile.config.currencyConfig ??
                  mobile.config.currencyCode ??
                  mobile.config.currency ??
                  'PKR',
                { fromServer: true },
              );
              mobileConfigRef.current = mobile.config;
              setMobileConfig(mobile.config);
            }
            await refreshSystemCurrency();
            ensureCurrent();
            setCatalogStatus('ready');
            const selectedMeta = storeId ? nextStores.find((store) => store.id === storeId) : null;
            if (selectedMeta && selectedMeta.orderEligible === false) {
              setCatalogError(
                selectedMeta.orderEligibilityReason || 'This store is not accepting orders right now.',
              );
            } else {
              setCatalogError('');
            }
            // Keep multi-store cart lines that are not in the focused store catalog.
            // Only drop lines that map to this catalog and are confirmed out of stock.
            const dropUnavailable = (prev: CartItem[]) =>
              prev.filter((item) => {
                const match = nextProducts.find((product) => product.id === item.productId);
                if (!match) return true;
                return match.inStock;
              });
            const keptCart = dropUnavailable(cartRef.current);
            setCart((prev) => {
              const next = dropUnavailable(prev);
              return next.length === prev.length ? prev : next;
            });
            if (keptCart.length) void hydrateCartProducts(keptCart);
            setCatalogRevision((revision) => revision + 1);
          } catch (error: unknown) {
            if (error instanceof CatalogRefreshSuperseded) throw error;
            // A superseded refresh/failure must never overwrite the active task's state.
            if (requestId !== catalogTaskIdRef.current) throw new CatalogRefreshSuperseded();
            setCatalogStatus('error');
            setCatalogError(error instanceof Error ? error.message : 'Could not refresh medicines');
            throw error;
          }
        },
        { maxAgeMs: CATALOG_FRESHNESS_MS, force: options?.force === true },
      );
    } catch {
      // Error state is applied inside the task; callers fire-and-forget.
    }
  }, [hydrateCartProducts, rememberProducts, refreshSystemCurrency, runners]);

  const selectStoreForCheckout = useCallback(async (id: string) => {
    const selectedAddressForEligibility =
      addressesRef.current.find((item) => item.id === selectedAddressIdRef.current) ?? null;
    const requestedAddressKey = addressRefreshKey(selectedAddressForEligibility);
    const currentAddressKey = () => {
      const latest =
        addressesRef.current.find((item) => item.id === selectedAddressIdRef.current) ?? null;
      return addressRefreshKey(latest);
    };
    const cachedTarget = storesRef.current.find((store) => store.id === id) ?? null;
    const eligibilityIsCurrent =
      Boolean(cachedTarget) && eligibilityAddressKeyRef.current === requestedAddressKey;
    // Re-check eligibility when the address changed before catalog refresh finished
    // (or when the store is not in the cached catalog).
    const target = eligibilityIsCurrent && cachedTarget
      ? cachedTarget
      : await loadStore(id, storeQueryForAddress(selectedAddressForEligibility));
    if (currentAddressKey() !== requestedAddressKey) {
      throw new Error(
        'Delivery address changed. Rechecking pharmacy eligibility for the new address.',
      );
    }
    const blockedReason = storeDeliveryBlockReason(
      target,
      mobileConfigRef.current.deliveryRadiusKm,
    );
    if (blockedReason) {
      throw new Error(blockedReason);
    }
    const token = ++storeSelectionTokenRef.current;
    // A manual store switch owns the catalog transition; abort any in-flight
    // refreshCatalog task so it cannot overwrite the chosen store's catalog.
    catalogTaskIdRef.current += 1;
    activeStoreSelectionRef.current = token;
    const previousStoreId = selectedStoreIdRef.current;
    selectedStoreIdRef.current = id;
    setSelectedStoreIdState(id);
    void saveStoredStoreId(id);
    setActivePromo(null);
    setCatalogStatus('loading');
    setStoreSwitchMessage('');
    try {
      const nextProducts = await loadCatalog({ storeId: id });
      if (activeStoreSelectionRef.current === token) {
        activeStoreSelectionRef.current = null;
      }
      if (currentAddressKey() !== requestedAddressKey) {
        // The address-change refresh owns selection/catalog state for the new address.
        throw new Error(
          'Delivery address changed. Rechecking pharmacy eligibility for the new address.',
        );
      }
      if (token !== storeSelectionTokenRef.current) {
        // A newer store selection or preferred pharmacy took over; never overwrite it.
        return { remapped: getSelectedCartItems(cartRef.current), products: productsRef.current };
      }
      const currentCart = cartRef.current;
      const currentProducts = Object.values(productByIdRef.current);
      const { cart: nextCart, remapped, dropped } = remapSelectedCartToStoreCatalog(
        currentCart,
        currentProducts.length ? currentProducts : productsRef.current,
        nextProducts,
      );
      setProducts(nextProducts);
      rememberProducts(nextProducts);
      setCart(nextCart);
      if (currentCart.length) {
        setStoreSwitchMessage(
          dropped
            ? `Switched stores. ${remapped.length} selected item(s) kept, ${dropped} unavailable at the new store.`
            : 'Switched stores. Cart prices and stock were rechecked.',
        );
      }
      setCatalogStatus('ready');
      setCatalogError('');
      setCatalogRevision((revision) => revision + 1);
      return { remapped, products: nextProducts };
    } catch (error: unknown) {
      if (activeStoreSelectionRef.current === token) {
        activeStoreSelectionRef.current = null;
        // Only roll back when no newer selection took over and the address is unchanged.
        if (
          token === storeSelectionTokenRef.current &&
          currentAddressKey() === requestedAddressKey
        ) {
          setCatalogStatus('error');
          setCatalogError(error instanceof Error ? error.message : 'Could not load store products');
          selectedStoreIdRef.current = previousStoreId;
          setSelectedStoreIdState(previousStoreId);
          void saveStoredStoreId(previousStoreId);
        }
      }
      throw error;
    }
  }, [rememberProducts]);

  const setSelectedStoreId = useCallback(
    (id: string) => {
      void selectStoreForCheckout(id).catch(() => undefined);
    },
    [selectStoreForCheckout],
  );

  const preferCheckoutStoreId = useCallback((id: string) => {
    const addressForEligibility =
      addressesRef.current.find((item) => item.id === selectedAddressIdRef.current) ?? null;
    const requestedAddressKey = addressRefreshKey(addressForEligibility);
    const baseToken = storeSelectionTokenRef.current;
    const apply = (target: Pharmacy) => {
      // Ignore a stale response when a newer selection/preference started since.
      if (storeSelectionTokenRef.current !== baseToken) return;
      const latestAddress =
        addressesRef.current.find((item) => item.id === selectedAddressIdRef.current) ?? null;
      if (addressRefreshKey(latestAddress) !== requestedAddressKey) return;
      if (storeDeliveryBlockReason(target, mobileConfigRef.current.deliveryRadiusKm)) return;
      // This preference supersedes any in-flight store switch.
      storeSelectionTokenRef.current += 1;
      if (activeStoreSelectionRef.current !== null) {
        activeStoreSelectionRef.current = null;
        setCatalogStatus('ready');
        setCatalogError('');
      }
      selectedStoreIdRef.current = id;
      setSelectedStoreIdState(id);
      void saveStoredStoreId(id);
    };
    const cached = storesRef.current.find((store) => store.id === id) ?? null;
    if (cached && eligibilityAddressKeyRef.current === requestedAddressKey) {
      apply(cached);
      return;
    }
    void loadStore(id, storeQueryForAddress(addressForEligibility))
      .then(apply)
      .catch(() => undefined);
  }, []);

  // Mid-request 401 clears Keychain in api.ts â€” mirror that into React so AuthNavigator becomes reachable.
  useEffect(() => {
    setSessionInvalidatedListener(() => {
      const pending = pendingCheckoutForSessionInvalidation({
        signedIn: authStatusRef.current === 'signedIn',
        state: navigationRef.getRootState(),
        storeId: selectedStoreIdRef.current,
      });
      // Only Checkout/address-completion 401s persist a resume intent. Unrelated
      // authenticated requests must fall back to the normal signed-in landing route.
      if (pending) {
        setPendingCheckout(pending);
        void savePendingCheckout(pending);
      }
      setAuthStatus('signedOut');
      setUser(null);
    });
    return () => setSessionInvalidatedListener(null);
  }, [setAuthStatus]);

  const cartCount = cartSelectionSummary.totalQuantity;

  const selectedTotals = useMemo(
    () =>
      computeSelectedCartTotals({
        cart,
        priceOf: (productId) =>
          (productById[productId] ?? products.find((entry) => entry.id === productId))?.price,
        quote,
        activePromoDiscount: activePromo?.discount,
      }),
    [cart, productById, products, quote, activePromo?.discount],
  );
  const subtotal = selectedTotals.subtotal;
  const discount = selectedTotals.discount;
  const total = selectedTotals.total;

  // Derive primitive quote inputs so product/cart object identity churn alone
  // never re-triggers planCheckout.
  const activePromoCode = activePromo?.code ?? '';
  const selectedIsEmpty = selectedCartItems.length === 0;
  const quoteProductState = useMemo(
    () =>
      resolveCartQuoteState(
        selectedCartItems,
        (productId) => productById[productId] ?? products.find((entry) => entry.id === productId),
      ),
    [selectedCartItems, productById, products],
  );
  const quoteMissingKey = quoteProductState.missingProductIds.join('|');
  const quoteNeedsRx = quoteProductState.needsPrescription;

  useEffect(() => {
    // A prior split confirmation only applies to the exact checked items it was shown for.
    setConfirmSplit(false);
    setQuoteError('');
  }, [selectedCartSignature]);

  useEffect(() => {
    const requestSignature = selectedCartSignature;
    if (quotedAddressKeyRef.current !== selectedAddressKey) {
      // Never display or allow paying against a quote from a previous or edited
      // address, even while the catalog/store refresh is still in progress.
      quotedAddressKeyRef.current = selectedAddressKey;
      setQuoteState(null);
      setCheckoutPlanState(null);
      setQuoteError('');
    }
    if (authStatus !== 'signedIn' || catalogStatus !== 'ready' || selectedIsEmpty) {
      setQuoteState(null);
      setCheckoutPlanState(null);
      setQuoteError('');
      return;
    }
    if (selectedDeliveryId !== 'pickup' && !selectedAddressId) {
      setQuoteState(null);
      setCheckoutPlanState(null);
      setQuoteError('Add a delivery address to see charges');
      return;
    }
    if (quoteMissingKey) {
      void hydrateCartProducts(cartRef.current);
      setQuoteState(null);
      setCheckoutPlanState(null);
      setQuoteError(
        'Some selected cart items are still loading. Prices will refresh when product details are available.',
      );
      return;
    }

    // Never show or pay against a quote/plan from previously checked items.
    setQuoteState(null);
    setCheckoutPlanState(null);
    setQuoteError('');

    let cancel = false;
    const requestItems = getSelectedCartItems(cartRef.current).map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    }));
    void planCheckout({
      deliveryType: selectedDeliveryId,
      promoCode: activePromoCode || undefined,
      prescriptionNumber: prescriptionNumber || undefined,
      addressId: selectedDeliveryId === 'pickup' ? undefined : selectedAddressId || undefined,
      items: requestItems,
    })
      .then((plan) => {
        if (cancel) return;
        setCheckoutPlanState({ signature: requestSignature, plan });
        const first = plan.stores[0];
        if (!first) {
          setQuoteState(null);
          return;
        }
        setQuoteState({
          signature: requestSignature,
          quote: {
            productSubtotal: plan.stores.reduce((sum, row) => sum + row.productSubtotal, 0),
            deliveryCharge: plan.stores.reduce((sum, row) => sum + row.deliveryCharge, 0),
            serviceCharge: plan.stores.reduce((sum, row) => sum + row.serviceCharge, 0),
            bfpCharge: plan.stores.reduce((sum, row) => sum + row.bfpCharge, 0),
            discount: plan.stores.reduce((sum, row) => sum + row.discount, 0),
            total: plan.combinedTotal,
            etaMinutes: first.etaMinutes,
            storeName: plan.stores.map((row) => row.storeName).join(' + '),
            requiresPrescription: quoteNeedsRx,
          } as ChargeQuote,
        });
        setQuoteError(
          quoteNeedsRx && !prescriptionNumber
            ? 'A verified prescription is required for one or more medicines in your cart.'
            : plan.split
              ? plan.message ?? ''
              : '',
        );
        if (!plan.split) setConfirmSplit(false);
      })
      .catch((error: unknown) => {
        if (!cancel) {
          setQuoteState(null);
          setCheckoutPlanState(null);
          setQuoteError(error instanceof Error ? error.message : 'Could not calculate charges');
        }
      });
    return () => {
      cancel = true;
    };
  }, [
    authStatus,
    catalogStatus,
    selectedIsEmpty,
    selectedCartSignature,
    hydrateCartProducts,
    selectedDeliveryId,
    selectedAddressId,
    selectedAddressKey,
    activePromoCode,
    prescriptionNumber,
    quoteMissingKey,
    quoteNeedsRx,
    catalogRevision,
  ]);

  const addToCart = useCallback(
    (productId: string, quantity = 1) => {
      const product =
        productByIdRef.current[productId] ?? products.find((entry) => entry.id === productId);
      if (!product?.inStock) return;
      rememberProducts([product]);
      setCart((prev) => {
        const existing = prev.find((item) => item.productId === productId);
        if (existing) {
          return prev.map((item) =>
            item.productId === productId ? { ...item, quantity: item.quantity + quantity } : item,
          );
        }
        return [...prev, { productId, quantity }];
      });
    },
    [products, rememberProducts],
  );

  const addProductToCart = useCallback(
    (product: Product, quantity = 1) => {
      if (!product.inStock) return;
      rememberProducts([product]);
      setCart((prev) => {
        const existing = prev.find((item) => item.productId === product.id);
        if (existing) {
          return prev.map((item) =>
            item.productId === product.id ? { ...item, quantity: item.quantity + quantity } : item,
          );
        }
        return [...prev, { productId: product.id, quantity }];
      });
    },
    [rememberProducts],
  );

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    setCart((prev) => {
      if (quantity <= 0) return prev.filter((item) => item.productId !== productId);
      const existing = prev.find((item) => item.productId === productId);
      if (!existing) return [...prev, { productId, quantity }];
      return prev.map((item) => (item.productId === productId ? { ...item, quantity } : item));
    });
  }, []);

  const toggleCartItemSelected = useCallback((productId: string) => {
    setCart((prev) => toggleCartItemSelection(prev, productId));
  }, []);

  const setAllCartItemsSelected = useCallback((selected: boolean) => {
    setCart((prev) => applySelectionToAllCartItems(prev, selected));
  }, []);

  const refreshFavorites = useCallback(async () => {
    setFavoritesStatus('loading');
    setFavoritesError('');
    try {
      const payload = await loadMyFavorites();
      const ids = payload.productIds ?? [];
      setFavorites(ids);
      setFavoritesStatus('ready');
      return ids;
    } catch (error: unknown) {
      setFavoritesStatus('error');
      setFavoritesError(error instanceof Error ? error.message : 'Could not load favorites');
      throw error;
    }
  }, []);

  const toggleFavorite = useCallback(async (productId: string) => {
    const wasFavorite = favorites.includes(productId);
    setFavorites((prev) =>
      wasFavorite ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
    try {
      if (wasFavorite) {
        await removeFavorite(productId);
      } else {
        await addFavorite(productId);
      }
      setFavoritesStatus('ready');
      setFavoritesError('');
    } catch (error: unknown) {
      setFavorites((prev) =>
        wasFavorite
          ? prev.includes(productId)
            ? prev
            : [...prev, productId]
          : prev.filter((id) => id !== productId),
      );
      setFavoritesStatus('error');
      setFavoritesError(error instanceof Error ? error.message : 'Could not update favorites');
      throw error;
    }
  }, [favorites]);

  const applyPromo = useCallback(async (code: string) => {
    try {
      const promo = await validatePromo(code);
      setActivePromo(promo);
      return true;
    } catch {
      setActivePromo(null);
      return false;
    }
  }, []);

  const clearPromo = useCallback(() => setActivePromo(null), []);

  const refreshAddresses = useCallback(async () => {
    const nextAddresses = (await loadMyAddresses()).filter(
      (item) => !isPlaceholderAddressId(item.id),
    );
    setAddresses(nextAddresses);
    setSelectedAddressId((prev) =>
      nextAddresses.some((item) => item.id === prev) ? prev : nextAddresses[0]?.id ?? '',
    );
    return nextAddresses;
  }, []);

  const addAddress = useCallback(async (input: AddressInput) => {
    const created = await createAddress(input);
    const nextAddresses = await loadMyAddresses().catch(() => [created]);
    setAddresses(nextAddresses.length ? nextAddresses : [created]);
    setSelectedAddressId(created.id);
    return created;
  }, []);

  const editAddress = useCallback(async (id: string, input: Partial<AddressInput>) => {
    const updated = await updateAddress(id, input);
    const nextAddresses = await loadMyAddresses().catch(() => {
      setAddresses((prev) => prev.map((item) => (item.id === id ? updated : item)));
      return [updated];
    });
    setAddresses(nextAddresses.length ? nextAddresses : [updated]);
    if (updated.isDefault) setSelectedAddressId(updated.id);
    return updated;
  }, []);

  const setDefaultAddress = useCallback(
    async (id: string) => editAddress(id, { isDefault: true }),
    [editAddress],
  );

  const removeAddress = useCallback(async (id: string) => {
    await deleteAddress(id);
    setAddresses((prev) => {
      const next = prev.filter((item) => item.id !== id);
      setSelectedAddressId((selected) => (selected === id ? next[0]?.id ?? '' : selected));
      return next;
    });
  }, []);

  const replaceCart = useCallback((items: CartItem[]) => {
    setCart(items);
  }, []);

  const refreshNearbyStores = useCallback(async (options?: { force?: boolean }) => {
    const deliveryType = selectedDeliveryIdRef.current;
    const address = addressesRef.current.find((item) => item.id === selectedAddressIdRef.current);
    if (!address || deliveryType === 'pickup') {
      // Invalidate any in-flight response for the previous address/type.
      nearbyRequestId.current += 1;
      setNearbyStores([]);
      setNearbyMessage(null);
      setNearbyLoading(false);
      setNearbyCoverageKey('');
      return;
    }
    const skus = getSelectedCartSkuRequirements(cartRef.current, (productId) => {
      const product =
        productByIdRef.current[productId] ??
        productsRef.current.find((entry) => entry.id === productId);
      return product?.sku;
    });
    const coverageKey = `${deliveryType}|${addressRefreshKey(address)}|${cartSkuRequirementsSignature(skus)}`;
    const requestKey = buildNearbyRequestKey({ address, deliveryType, skus });
    if (nearbyLastKeyRef.current !== requestKey) {
      nearbyLastKeyRef.current = requestKey;
      runners.nearby.clearCompleted();
    }
    const requestId = ++nearbyRequestId.current;
    const hasFreshResult =
      !options?.force && runners.nearby.getFresh(requestKey, NEARBY_FRESHNESS_MS) !== undefined;
    if (!hasFreshResult) {
      setNearbyLoading(true);
      setNearbyMessage(null);
      setNearbyCoverageKey('');
    }
    try {
      const { value } = await runners.nearby.run(
        requestKey,
        () => loadNearbyStores({ address, deliveryType, skus }),
        { maxAgeMs: NEARBY_FRESHNESS_MS, force: options?.force },
      );
      if (requestId !== nearbyRequestId.current) return;
      setNearbyStores(value.stores);
      setNearbyMessage(value.message);
      setNearbyCoverageKey(coverageKey);
      setNearbyLoading(false);
    } catch (error) {
      if (requestId !== nearbyRequestId.current) return;
      runners.nearby.clearCompleted();
      setNearbyStores([]);
      setNearbyCoverageKey('');
      const detail = error instanceof Error ? error.message : '';
      setNearbyMessage(
        detail && !/timeout|network request failed/i.test(detail)
          ? detail
          : 'Could not check delivery coverage. Try again.',
      );
      setNearbyLoading(false);
    }
  }, [runners]);

  // When the selected delivery address changes (selection, creation, edit,
  // delete or default), recompute store eligibility and nearby coverage.
  // Dedupe on the last triggered key (not the last completed load) so a quick
  // A -> B -> A edit still forces a fresh check for A.
  useEffect(() => {
    if (authStatus !== 'signedIn') return;
    if (addressRefreshTriggeredKeyRef.current === selectedAddressKey) return;
    addressRefreshTriggeredKeyRef.current = selectedAddressKey;
    void refreshNearbyStores({ force: true });
    void refreshCatalog({ force: true });
  }, [authStatus, selectedAddressKey, refreshCatalog, refreshNearbyStores]);

  const refreshCheckoutPlan = useCallback(async () => {
    if (authStatus !== 'signedIn' || selectedCartItems.length === 0) {
      setCheckoutPlanState(null);
      return;
    }
    let planItems = selectedCartItems.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    }));
    const nearbySelection = selectedStoreId
      ? nearbyStores.find((store) => store.id === selectedStoreId)
      : undefined;
    const forceSingleStore = Boolean(selectedStoreId) && (!nearbySelection || nearbySelection.canFulfillAll);
    if (selectedStoreId && forceSingleStore) {
      const { remapped } = await selectStoreForCheckout(selectedStoreId);
      planItems = remapped.map((item) => ({ productId: item.productId, quantity: item.quantity }));
      if (!planItems.length) {
        setCheckoutPlanState(null);
        throw new Error('Selected pharmacy cannot fulfill the selected items in your cart');
      }
    }
    const plan = await planCheckout({
      deliveryType: selectedDeliveryId,
      items: planItems,
      promoCode: activePromo?.code,
      prescriptionNumber: prescriptionNumber || undefined,
      addressId: selectedDeliveryId === 'pickup' ? undefined : selectedAddressId || undefined,
    });
    setCheckoutPlanState({ signature: cartItemsSignature(planItems), plan });
    if (!plan.split) setConfirmSplit(false);
  }, [
    authStatus,
    selectedCartItems,
    selectedDeliveryId,
    selectedAddressId,
    activePromo?.code,
    prescriptionNumber,
    selectedStoreId,
    selectStoreForCheckout,
    nearbyStores,
  ]);

  const beginCheckout = useCallback(() => {
    if (authStatus === 'signedIn' && hasCustomerSession() && user) {
      return 'checkout' as const;
    }
    // Always persist pending before auth handoff so CheckoutResume can reopen checkout.
    const pending: PendingCheckout = { action: 'checkout', storeId: selectedStoreId };
    setPendingCheckout(pending);
    void savePendingCheckout(pending);
    return 'auth' as const;
  }, [authStatus, selectedStoreId, user]);

  const clearPendingCheckout = useCallback(() => {
    setPendingCheckout(null);
    void savePendingCheckout(null);
  }, []);

  const placeOrder = useCallback(async (cardDetails?: {
    cardholderName: string;
    cardNumber: string;
    expiry: string;
    cvv: string;
  }) => {
    if (placeOrderInFlightRef.current) {
      throw new Error('Order already in progress. Please wait.');
    }
    placeOrderInFlightRef.current = true;
    try {
      if (authStatus !== 'signedIn' || !hasCustomerSession()) {
        throw new Error('Sign in to place this order');
      }
      if (!selectedCartItems.length) {
        throw new Error('Select at least one item in your cart to checkout');
      }
      // Remap checked lines onto the selected pharmacy only for single-store intent
      // (canFulfillAll / no nearby list). Unchecked lines stay untouched in the cart.
      // Partial-coverage nearby picks keep multi-store productIds so plan/checkout can split.
      let workingProducts = products;
      let workingCart = selectedCartItems;
      const nearbySelection = selectedStoreId
        ? nearbyStores.find((store) => store.id === selectedStoreId)
        : undefined;
      const forceSingleStore = Boolean(selectedStoreId) && (!nearbySelection || nearbySelection.canFulfillAll);
      if (selectedStoreId && forceSingleStore) {
        // Skip the redundant store reload/remap when every checked line already
        // belongs to the chosen pharmacy. This also avoids mutating the cart or
        // promo state on a checkout that may fail before completion.
        const alreadyAtSelectedStore = selectedCartItems.every((item) => {
          const product =
            productByIdRef.current[item.productId] ??
            products.find((entry) => entry.id === item.productId);
          return product?.storeId === selectedStoreId;
        });
        if (!alreadyAtSelectedStore) {
          const selected = await selectStoreForCheckout(selectedStoreId);
          workingCart = selected.remapped;
          workingProducts = selected.products;
          if (!workingCart.length) {
            throw new Error('Selected pharmacy cannot fulfill the selected items in your cart');
          }
        }
      }

      const lines: { product: Product; quantity: number }[] = [];
      for (const item of workingCart) {
        const product =
          workingProducts.find((entry) => entry.id === item.productId) ??
          productByIdRef.current[item.productId];
        if (!product?.storeId) {
          throw new Error('Some selected cart items are still loading. Wait a moment and try again.');
        }
        lines.push({ product, quantity: item.quantity });
      }
      if (lines.length === 0) {
        throw new Error('Select at least one item in your cart to checkout');
      }
      if (
        forceSingleStore &&
        selectedStoreId &&
        lines.some((line) => line.product.storeId !== selectedStoreId)
      ) {
        throw new Error('Cart still references another pharmacy. Reselect the nearby store and try again.');
      }
      if (lines.some((line) => Boolean(line.product.rxRequired)) && !prescriptionNumber?.trim()) {
        throw new Error('Upload and verify a prescription before ordering prescription medicines');
      }

      const payment = paymentMethods.find((method) => method.id === selectedPaymentId);
      if (!payment) {
        throw new Error('Select a payment method');
      }
      const address = addresses.find((item) => item.id === selectedAddressId);
      const isPickup = selectedDeliveryId === 'pickup';
      const isPlaceholderAddress = !address || isPlaceholderAddressId(address.id);
      if (!isPickup && (!selectedAddressId || isPlaceholderAddress)) {
        throw new Error('Add a real delivery address before placing a delivery order. Pickup orders are not assigned to riders.');
      }
      if (!isPickup && !address) {
        throw new Error('Selected delivery address was not found');
      }
      if (!isPickup && address) {
        if (!isAddressComplete(address)) {
          throw new Error(
            `Complete address details before paying: ${missingAddressFields(address).join(', ')}.`,
          );
        }
      }
      const checkoutContact = resolveCheckoutContact({
        deliveryType: selectedDeliveryId,
        enteredName: pickupName,
        enteredPhone: pickupPhone,
        addressRecipientName: address?.recipientName,
        addressPhone: address?.phone,
        profileName: user?.name,
        profilePhone: user?.phone,
      });
      const contactErrors = validateCheckoutContact(checkoutContact, selectedDeliveryId);
      if (hasCheckoutContactErrors(contactErrors)) {
        throw new Error(formatCheckoutContactError(contactErrors));
      }
      const recipientName = checkoutContact.name;
      const recipientPhone = checkoutContact.phone;
      const checkoutAddress =
        !isPickup && address
          ? {
              ...address,
              recipientName,
              phone: recipientPhone,
            }
          : undefined;
      const paymentLabel = payment.label;
      const wantsCod = isCodPaymentLabel(paymentLabel) || payment.type === 'cod';
      const wantsCard = isSimulatedCardPayment(payment);

      const planItems = lines.map((line) => ({ productId: line.product.id, quantity: line.quantity }));
      const plan = await planCheckout({
        deliveryType: selectedDeliveryId,
        items: planItems,
        promoCode: activePromo?.code,
        prescriptionNumber: prescriptionNumber || undefined,
        addressId: isPickup ? undefined : selectedAddressId || undefined,
      });
      setCheckoutPlanState({ signature: cartItemsSignature(planItems), plan });
      // Never auto-confirm a newly discovered split â€” surface the checkbox first.
      if (plan.split && !confirmSplit) {
        throw new Error(plan.message || 'Confirm the multi-store split before placing orders');
      }
      if (
        forceSingleStore &&
        selectedStoreId &&
        plan.stores.length === 1 &&
        plan.stores[0]?.storeId !== selectedStoreId
      ) {
        throw new Error('Checkout plan did not use the selected pharmacy. Try again.');
      }
      const chargeTotal = plan.combinedTotal;
      if (!plan.stores.length) {
        throw new Error(quoteError || 'Wait for delivery charges to finish calculating before placing the order');
      }

      let paymentTransactionId: string | undefined;
      let paymentStatus: 'paid' | 'unpaid' | undefined;
      let transactionId: string | null = null;

      if (wantsCod) {
        paymentStatus = 'unpaid';
        pendingCardPaymentRef.current = null;
      } else if (wantsCard) {
        if (!cardDetails) {
          throw new Error('Enter card name and card details to continue');
        }
        const name = cardDetails.cardholderName.trim();
        const pan = cardDetails.cardNumber.replace(/\D/g, '');
        const expiry = cardDetails.expiry.trim();
        const cvv = cardDetails.cvv.replace(/\D/g, '');
        if (name.length < 2 || pan.length < 13 || !/^\d{2}\/\d{2}$/.test(expiry) || cvv.length < 3) {
          throw new Error('Enter a valid cardholder name, card number, expiry (MM/YY), and CVV');
        }
        const method = cardMethodFromPayment(payment);
        const fingerprint = buildCardPaymentFingerprint({
          amount: chargeTotal,
          method,
          cardholderName: name,
          cardNumber: pan,
          expiry,
        });
        const reuse = shouldReusePendingCardPayment(
          pendingCardPaymentRef.current,
          fingerprint,
          chargeTotal,
        );
        const idempotencyKey = reuse
          ? pendingCardPaymentRef.current!.idempotencyKey
          : newCardPaymentIdempotencyKey();
        const paymentResult = await simulateCardPayment({
          amount: chargeTotal,
          method,
          cardholderName: name,
          cardNumber: pan,
          expiry,
          cvv,
          idempotencyKey,
        });
        if (paymentResult.status !== 'succeeded') {
          pendingCardPaymentRef.current = null;
          throw new Error(paymentResult.failureMessage || 'Card payment failed. Try another card or Cash on Delivery.');
        }
        paymentTransactionId = paymentResult.id;
        paymentStatus = 'paid';
        transactionId = paymentResult.transactionId;
        pendingCardPaymentRef.current = {
          fingerprint,
          idempotencyKey,
          paymentTransactionId: paymentResult.id,
          amount: chargeTotal,
        };
      } else {
        throw new Error('Select Cash on Delivery, Debit Card, or Credit Card');
      }

      const cartFingerprint = checkoutItemsFingerprint(planItems);
      const fingerprint = `${selectedDeliveryId}|${selectedAddressId}|${selectedPaymentId}|${selectedStoreId || ''}|${cartFingerprint}|${activePromo?.code || ''}|${paymentTransactionId || ''}`;
      if (!checkoutIdempotencyRef.current || !checkoutIdempotencyRef.current.startsWith(`${fingerprint}::`)) {
        checkoutIdempotencyRef.current = `${fingerprint}::chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      }
      const idempotencyKey = checkoutIdempotencyRef.current.split('::')[1]!;

      let placedGroup;
      try {
        placedGroup = await placeCheckout({
          deliveryType: selectedDeliveryId,
          paymentLabel,
          paymentStatus,
          paymentTransactionId,
          items: planItems,
          idempotencyKey,
          confirmSplit: plan.split ? true : undefined,
          promoCode: activePromo?.code,
          prescriptionNumber: prescriptionNumber || undefined,
          addressId: isPickup ? undefined : selectedAddressId || undefined,
          address: checkoutAddress,
          pickupContact: isPickup ? { recipientName, phone: recipientPhone } : undefined,
          recipientName,
          recipientPhone,
          addressLine: isPickup ? undefined : address?.line,
        });
      } catch (error) {
        // Keep pendingCardPaymentRef so a safe retry reuses the same simulate idempotency key / txn.
        throw error;
      }
      pendingCardPaymentRef.current = null;
      clearPendingCheckout();
      checkoutIdempotencyRef.current = null;

      const primary = placedGroup.orders[0];
      if (!primary) throw new Error('Checkout did not return an order');
      const store = stores.find((item) => item.id === primary.storeId);
      const tracking = mobileConfig.tracking;
      const etaMinutes =
        selectedDeliveryId === 'express'
          ? tracking.expressEtaMinutes
          : selectedDeliveryId === 'pickup'
            ? tracking.pickupEtaMinutes ?? 40
            : tracking.standardEtaMinutes;
      const riderName = primary.riderName ?? null;
      const relatedOrderIds = placedGroup.orders.map((entry) => entry.id).filter(Boolean);
      const order: Order = {
        id: primary.id,
        relatedOrderIds: relatedOrderIds.length > 1 ? relatedOrderIds : undefined,
        total: placedGroup.combinedTotal,
        itemCount: placedGroup.orders.reduce((sum, entry) => sum + entry.itemCount, 0),
        deliveryType: selectedDeliveryId,
        paymentLabel: primary.paymentLabel || paymentLabel,
        paymentStatus: primary.paymentStatus || paymentStatus,
        transactionId: transactionId || primary.transactionId || placedGroup.transactionId || null,
        createdAt: new Date().toISOString(),
        status: 'placed',
        storeName:
          placedGroup.orders.length > 1
            ? placedGroup.orders.map((entry) => entry.storeName).join(' + ')
            : primary.storeName || store?.name,
        storeAddress: store?.address,
        openUntil: store?.openUntil,
        addressLine: isPickup ? store?.address || primary.addressLine : primary.addressLine,
        recipientName: primary.recipientName || recipientName,
        recipientPhone: primary.recipientPhone || recipientPhone,
        // Never invent a rider â€” only use backend-assigned values.
        riderName,
        riderPhone: primary.riderPhone ?? null,
        waitingForRider: selectedDeliveryId !== 'pickup' && !riderName,
        etaMinutes,
        distanceKm: tracking.defaultDistanceKm,
        productSubtotal:
          placedGroup.orders.reduce((sum, entry) => sum + (entry.productSubtotal ?? 0), 0) ||
          plan.stores.reduce((sum, entry) => sum + entry.productSubtotal, 0),
        deliveryCharge:
          placedGroup.orders.reduce((sum, entry) => sum + (entry.deliveryCharge ?? 0), 0) ||
          plan.stores.reduce((sum, entry) => sum + entry.deliveryCharge, 0),
        serviceCharge:
          placedGroup.orders.reduce((sum, entry) => sum + (entry.serviceCharge ?? 0), 0) ||
          plan.stores.reduce((sum, entry) => sum + entry.serviceCharge, 0),
        bfpCharge:
          placedGroup.orders.reduce((sum, entry) => sum + (entry.bfpCharge ?? 0), 0) ||
          plan.stores.reduce((sum, entry) => sum + entry.bfpCharge, 0),
        discount:
          placedGroup.orders.reduce((sum, entry) => sum + (entry.discount ?? 0), 0) ||
          plan.stores.reduce((sum, entry) => sum + entry.discount, 0),
        steps:
          selectedDeliveryId === 'pickup'
            ? [
                { id: 'confirmed', title: 'Order confirmed', timeLabel: 'Just now', completed: true },
                { id: 'packed', title: 'Preparing for pickup', timeLabel: 'â€”', completed: false },
                { id: 'ready', title: 'Ready for pickup', timeLabel: 'â€”', completed: false },
                { id: 'collected', title: 'Collected', timeLabel: 'â€”', completed: false },
              ]
            : [
                { id: 'confirmed', title: 'Order confirmed', timeLabel: 'Just now', completed: true },
                {
                  id: 'packed',
                  title: riderName ? 'Rider assigned' : 'Waiting for rider assignment',
                  timeLabel: riderName ? 'Just now' : 'â€”',
                  completed: Boolean(riderName),
                },
                { id: 'on_way', title: 'On the way', timeLabel: 'â€”', completed: false },
                { id: 'delivered', title: 'Delivered', timeLabel: 'â€”', completed: false },
              ],
      };
      setLastOrder(order);
      setOrderCount((count) => count + 1);
      const pendingRefillId = await loadPendingRefillId();
      if (pendingRefillId) {
        try {
          await completeSubscriptionRefill(pendingRefillId, {
            orderNumber: order.id,
          });
          await savePendingRefillId(null);
        } catch {
          // Keep the approved refill open if this order does not match it.
        }
      }
      // Remove only the checked/purchased lines; unselected lines stay in the cart.
      // The cart persistence effect writes the remaining lines (or clears storage when empty).
      setCart((prev) => removePurchasedCartItems(prev, planItems));
      setActivePromo(null);
      setCheckoutPlanState(null);
      setConfirmSplit(false);
      return order;
    } finally {
      placeOrderInFlightRef.current = false;
    }
  }, [
    authStatus,
    selectedCartItems,
    products,
    selectedAddressId,
    selectedDeliveryId,
    selectedPaymentId,
    activePromo,
    addresses,
    paymentMethods,
    mobileConfig.tracking,
    prescriptionNumber,
    stores,
    quoteError,
    confirmSplit,
    pickupName,
    pickupPhone,
    user,
    clearPendingCheckout,
    selectedStoreId,
    selectStoreForCheckout,
    nearbyStores,
  ]);

  const updateLastOrderProgress = useCallback((distanceKm: number, etaMinutes: number, completedSteps: number) => {
    setLastOrder((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        distanceKm,
        etaMinutes,
        steps: prev.steps.map((step, index) => ({ ...step, completed: index < completedSteps })),
      };
    });
  }, []);

  const updateProfile = useCallback(async (input: ProfileUpdateInput) => {
    const updatedUser = await updateCustomerProfile(input);
    setUser(updatedUser);
    return updatedUser;
  }, []);
  const isAuthenticated = authStatus === 'signedIn' && Boolean(user) && hasCustomerSession();

  const value = useMemo(
    () => ({
      authStatus,
      isAuthenticated,
      signIn,
      signUp,
      completeEmailVerification,
      signOut,
      products,
      stores,
      selectedStoreId,
      selectedStore,
      setSelectedStoreId,
      selectStoreForCheckout,
      preferCheckoutStoreId,
      catalogStatus,
      catalogError,
      user,
      updateProfile,
      orderCount,
      quote,
      cart,
      favorites,
      favoritesStatus,
      favoritesError,
      promoApplied,
      activePromo,
      mobileConfig,
      addresses,
      deliveryOptions,
      paymentMethods,
      selectedAddressId,
      selectedDeliveryId,
      selectedPaymentId,
      prescriptionNumber,
      quoteError,
      lastOrder,
      unreadNotificationCount,
      refreshUnreadNotifications,
      currencyCode,
      cartCount,
      selectedCartCount,
      selectedCartLineCount,
      allCartItemsSelected,
      toggleCartItemSelected,
      setAllCartItemsSelected,
      subtotal,
      discount,
      total,
      storeSwitchMessage,
      pendingCheckout,
      beginCheckout,
      clearPendingCheckout,
      nearbyStores,
      nearbyMessage,
      nearbyLoading,
      nearbyStatus,
      refreshNearbyStores,
      checkoutPlan,
      refreshCheckoutPlan,
      confirmSplit,
      setConfirmSplit,
      pickupName,
      pickupPhone,
      setPickupName,
      setPickupPhone,
      getProduct,
      rememberProducts,
      refreshCatalog,
      addToCart,
      addProductToCart,
      removeFromCart,
      setQuantity,
      refreshFavorites,
      toggleFavorite,
      applyPromo,
      clearPromo,
      setSelectedAddressId,
      setSelectedDeliveryId,
      setSelectedPaymentId,
      setPrescriptionNumber,
      replaceCart,
      refreshAddresses,
      addAddress,
      editAddress,
      removeAddress,
      setDefaultAddress,
      placeOrder,
      updateLastOrderProgress,
    }),
    [
      authStatus,
      isAuthenticated,
      signIn,
      signUp,
      completeEmailVerification,
      signOut,
      products,
      stores,
      selectedStoreId,
      selectedStore,
      setSelectedStoreId,
      selectStoreForCheckout,
      preferCheckoutStoreId,
      catalogStatus,
      catalogError,
      user,
      updateProfile,
      orderCount,
      quote,
      cart,
      favorites,
      favoritesStatus,
      favoritesError,
      promoApplied,
      activePromo,
      mobileConfig,
      addresses,
      deliveryOptions,
      paymentMethods,
      selectedAddressId,
      selectedDeliveryId,
      selectedPaymentId,
      prescriptionNumber,
      quoteError,
      lastOrder,
      unreadNotificationCount,
      refreshUnreadNotifications,
      currencyCode,
      cartCount,
      selectedCartCount,
      selectedCartLineCount,
      allCartItemsSelected,
      toggleCartItemSelected,
      setAllCartItemsSelected,
      subtotal,
      discount,
      total,
      storeSwitchMessage,
      pendingCheckout,
      beginCheckout,
      clearPendingCheckout,
      nearbyStores,
      nearbyMessage,
      nearbyLoading,
      nearbyStatus,
      refreshNearbyStores,
      checkoutPlan,
      refreshCheckoutPlan,
      confirmSplit,
      pickupName,
      pickupPhone,
      getProduct,
      rememberProducts,
      refreshCatalog,
      addToCart,
      addProductToCart,
      removeFromCart,
      setQuantity,
      refreshFavorites,
      toggleFavorite,
      applyPromo,
      clearPromo,
      replaceCart,
      refreshAddresses,
      addAddress,
      editAddress,
      removeAddress,
      setDefaultAddress,
      placeOrder,
      updateLastOrderProgress,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}



