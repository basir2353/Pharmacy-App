import Ionicons from 'react-native-vector-icons/Ionicons';
import { router } from '@/navigation/router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassCard } from '@/components/glass';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useApp } from '@/context/AppContext';
import {
  isPlaceholderAddressId,
  isSimulatedCardPayment,
  paymentMethodCaption,
} from '@/lib/customerCleanup';
import { isAddressComplete, missingAddressFields } from '@/lib/addressComplete';
import {
  buildCheckoutContactUiState,
  formatCheckoutContactError,
  hasCheckoutContactErrors,
  normalizeCheckoutSubmissionError,
  validateCheckoutContact,
  type CheckoutContactErrors,
  type CheckoutContactInput,
} from '@/lib/checkoutContact';
import {
  computeCheckoutKeyboardInset,
  type CheckoutKeyboardMetrics,
} from '@/lib/checkoutKeyboard';
import { loadPublishedTestCards } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import {
  eligibleNearbyStores,
  hasEligibleNearbyCoverage,
  resolveDeliveryRadiusKm,
} from '@/lib/storeDelivery';
import { colors, radii, shadows, spacing } from '@/theme';

function paymentBadgeLabel(type: string) {
  if (type === 'cod') return 'COD';
  if (type === 'debit_card') return 'DEBIT';
  if (type === 'credit_card') return 'CREDIT';
  if (type === 'apple_pay') return 'Pay';
  return 'CARD';
}

export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const {
    cart,
    cartCount,
    selectedCartCount,
    selectedCartLineCount,
    products,
    total,
    addresses,
    deliveryOptions,
    paymentMethods,
    selectedAddressId,
    selectedDeliveryId,
    selectedPaymentId,
    setSelectedDeliveryId,
    setSelectedPaymentId,
    selectStoreForCheckout,
    preferCheckoutStoreId,
    placeOrder,
    quote,
    quoteError,
    selectedStoreId,
    selectedStore,
    prescriptionNumber,
    isAuthenticated,
    beginCheckout,
    nearbyStores,
    nearbyMessage,
    nearbyStatus,
    refreshNearbyStores,
    checkoutPlan,
    confirmSplit,
    setConfirmSplit,
    pickupName,
    pickupPhone,
    setPickupName,
    setPickupPhone,
    user,
    mobileConfig,
  } = useApp();
  const deliveryRadiusKm = resolveDeliveryRadiusKm(mobileConfig.deliveryRadiusKm);
  const [processing, setProcessing] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [contactErrors, setContactErrors] = useState<CheckoutContactErrors>({});
  const scrollRef = useRef<ScrollViewInstance>(null);
  const focusedInputSectionRef = useRef<'contact' | 'card' | null>(null);
  const contactCardYRef = useRef(0);
  const [rootHeight, setRootHeight] = useState(0);
  const [keyboardMetrics, setKeyboardMetrics] = useState<
    Omit<CheckoutKeyboardMetrics, 'screenHeight'> | null
  >(null);
  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [testCardHint, setTestCardHint] = useState(
    'Success: 4111111111111111 Ã‚Â· Decline: 4000000000000002 Ã‚Â· Expiry 12/30 Ã‚Â· CVV 123',
  );
  const [successTestCard, setSuccessTestCard] = useState<{
    number: string;
    expiryHint: string;
    cvvHint: string;
  } | null>(null);

  const address = addresses.find((a) => a.id === selectedAddressId) ?? addresses[0] ?? {
    id: '',
    label: 'Address',
    line: 'No saved address',
  };
  const delivery =
    deliveryOptions.find((option) => option.id === selectedDeliveryId) ??
    deliveryOptions[0] ?? {
      id: 'express' as const,
      title: 'Express',
      eta: '20-30 min',
      priceLabel: 'From charges',
    };
  const isPickup = selectedDeliveryId === 'pickup';
  const canDeliver = Boolean(address?.id) && !isPlaceholderAddressId(address.id);
  const addressReady = !canDeliver || isAddressComplete(address);
  const contactInput: CheckoutContactInput = {
    deliveryType: selectedDeliveryId,
    enteredName: pickupName,
    enteredPhone: pickupPhone,
    addressRecipientName: address.recipientName,
    addressPhone: address.phone,
    profileName: user?.name,
    profilePhone: user?.phone,
  };
  const contactUi = buildCheckoutContactUiState(contactInput);
  const contact = contactUi.effective;
  const clearContactError = (field: keyof CheckoutContactErrors) => {
    if (!hasCheckoutContactErrors(contactErrors)) return;
    const next = { ...contactErrors, [field]: undefined };
    setContactErrors(next);
    if (!hasCheckoutContactErrors(next)) setOrderError('');
  };
  const selectedPayment = paymentMethods.find((method) => method.id === selectedPaymentId);
  const needsCardForm = selectedPayment ? isSimulatedCardPayment(selectedPayment) : false;
  // Delivery checkout is only allowed after the current address has a fresh
  // nearby-store coverage result with at least one eligible pharmacy within
  // the configured platform radius. Missing/invalid distance fails closed.
  const coverageChecking = nearbyStatus === 'idle' || nearbyStatus === 'loading';
  const eligibleNearby = useMemo(
    () =>
      hasEligibleNearbyCoverage(nearbyStatus, nearbyStores, deliveryRadiusKm)
        ? eligibleNearbyStores(nearbyStores, deliveryRadiusKm)
        : [],
    [nearbyStatus, nearbyStores, deliveryRadiusKm],
  );
  const hasDeliveryCoverage =
    !isPickup &&
    canDeliver &&
    addressReady &&
    hasEligibleNearbyCoverage(nearbyStatus, nearbyStores, deliveryRadiusKm);
  const coverageBlocksCheckout =
    !isPickup && canDeliver && addressReady && !hasDeliveryCoverage;
  const radiusPattern = String(deliveryRadiusKm).replace('.', '\\.');
  const coverageBlockMessage = coverageChecking
    ? 'Checking pharmacy delivery coverage for your selected address. Try again in a moment.'
    : nearbyStatus === 'error'
      ? `${nearbyMessage || 'Could not check delivery coverage.'} Delivery is only available from pharmacies within ${deliveryRadiusKm} km of your selected address. Try again or select Store Pickup.`
      : nearbyMessage && new RegExp(`\\b${radiusPattern}\\s*km\\b`, 'i').test(nearbyMessage)
        ? `${nearbyMessage} Choose a nearer address or select Store Pickup.`
        : `${nearbyMessage || 'No pharmacy can deliver to this address.'} Delivery is limited to a ${deliveryRadiusKm} km radius from your selected address; choose a nearer address or select Store Pickup.`;
  const quoteBlocking =
    selectedCartCount === 0 ||
    Boolean(quoteError && !checkoutPlan?.split) ||
    !quote ||
    coverageBlocksCheckout ||
    Boolean(checkoutPlan?.split && !confirmSplit);

  useEffect(() => {
    if (!isAuthenticated) {
      beginCheckout();
      // RootNavigation switches to AuthNavigator; CheckoutResume reopens after re-auth.
    }
    // Do not clear pendingCheckout here Ã¢â‚¬â€ resume after sign-in depends on it.
    // placeOrder / CheckoutResume clear it after a successful handoff.
  }, [isAuthenticated, beginCheckout]);

  useEffect(() => {
    if (!isAuthenticated || isPickup || !addressReady) return;
    void refreshNearbyStores().catch(() => undefined);
  }, [
    isAuthenticated,
    isPickup,
    selectedDeliveryId,
    addressReady,
    address?.id,
    address?.line,
    cart,
    products,
    refreshNearbyStores,
  ]);

  useEffect(() => {
    // Only act on eligible nearby rows that belong to the current address/coverage check.
    if (isPickup || nearbyStatus !== 'ready' || eligibleNearby.length === 0) return;
    const stillValid = eligibleNearby.some((store) => store.id === selectedStoreId);
    if (stillValid) return;
    const preferred = eligibleNearby.find((store) => store.canFulfillAll) ?? eligibleNearby[0];
    if (!preferred) return;
    if (preferred.canFulfillAll) {
      void selectStoreForCheckout(preferred.id).catch(() => undefined);
    } else {
      // Keep multi-store cart lines; only mark preferred pharmacy for distance/ETA messaging.
      preferCheckoutStoreId(preferred.id);
    }
  }, [
    isPickup,
    nearbyStatus,
    eligibleNearby,
    selectedStoreId,
    selectStoreForCheckout,
    preferCheckoutStoreId,
  ]);

  useEffect(() => {
    if (!needsCardForm) return;
    let cancelled = false;
    void loadPublishedTestCards()
      .then((payload) => {
        if (cancelled) return;
        const success = payload.cards.find((card) => card.outcome === 'succeeded');
        const decline = payload.cards.find((card) => card.outcome === 'failed');
        if (success) {
          setSuccessTestCard({
            number: success.number,
            expiryHint: success.expiryHint || '12/30',
            cvvHint: success.cvvHint || '123',
          });
        }
        if (!success && !decline) return;
        setTestCardHint(
          [
            success ? `Success: ${success.number}` : null,
            decline ? `Decline: ${decline.number}` : null,
            `Expiry ${success?.expiryHint || decline?.expiryHint || '12/30'}`,
            `CVV ${success?.cvvHint || decline?.cvvHint || '123'}`,
          ]
            .filter(Boolean)
            .join(' Ã‚Â· '),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [needsCardForm]);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardMetrics({
        height: event.endCoordinates.height,
        screenY: event.endCoordinates.screenY,
      });
    });
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardMetrics(null);
    });
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      const section = focusedInputSectionRef.current;
      if (!section) return;
      if (timer) clearTimeout(timer);
      // Wait for the keyboard inset padding to resize the scroll viewport, then reveal the focused section.
      timer = setTimeout(() => {
        if (section === 'card') {
          scrollRef.current?.scrollToEnd({ animated: true });
        } else {
          scrollRef.current?.scrollTo({
            y: Math.max(0, contactCardYRef.current - 8),
            animated: true,
          });
        }
      }, 120);
    });
    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  const keyboardInset = computeCheckoutKeyboardInset({
    platform: Platform.OS,
    rootHeight,
    keyboard: keyboardMetrics
      ? { ...keyboardMetrics, screenHeight: Dimensions.get('screen').height }
      : null,
    safeAreaBottom: insets.bottom,
  });

  const cardReady = useMemo(() => {
    if (!needsCardForm) return true;
    const pan = cardNumber.replace(/\D/g, '');
    const cvv = cardCvv.replace(/\D/g, '');
    return (
      cardholderName.trim().length >= 2 &&
      pan.length >= 13 &&
      /^\d{2}\/\d{2}$/.test(cardExpiry.trim()) &&
      cvv.length >= 3
    );
  }, [needsCardForm, cardholderName, cardNumber, cardExpiry, cardCvv]);

  const onPay = () => {
    if (processing) return;
    if (selectedCartCount === 0) {
      setOrderError(
        cartCount === 0
          ? 'Cart is empty'
          : 'Select at least one item in your cart to check out',
      );
      return;
    }
    if (!isPickup && !canDeliver) {
      setOrderError('Add a delivery address first. Pickup orders stay at the pharmacy and are not sent to riders.');
      router.push('/addresses');
      return;
    }
    if (!isPickup && canDeliver && !addressReady) {
      setOrderError(`Complete address details: ${missingAddressFields(address).join(', ')}.`);
      router.push(
        `/addresses?completeId=${encodeURIComponent(address.id)}&returnTo=Checkout`,
      );
      return;
    }
    if (checkoutPlan?.split && !confirmSplit) {
      setOrderError('Confirm the multi-store split before placing orders');
      return;
    }
    const nextContactErrors = validateCheckoutContact(contact, selectedDeliveryId);
    if (hasCheckoutContactErrors(nextContactErrors)) {
      setContactErrors(nextContactErrors);
      setOrderError(formatCheckoutContactError(nextContactErrors));
      return;
    }
    setContactErrors({});
    if (coverageBlocksCheckout) {
      setOrderError(coverageBlockMessage);
      return;
    }
    if (quoteBlocking) {
      setOrderError(
        nearbyMessage ||
          quoteError ||
          'Wait for delivery charges to finish calculating',
      );
      return;
    }
    if (needsCardForm && !cardReady) {
      setOrderError('Enter TEST MODE cardholder name, number, expiry (MM/YY), and CVV');
      return;
    }
    setProcessing(true);
    setOrderError('');
    void placeOrder(
      needsCardForm
        ? {
            cardholderName,
            cardNumber,
            expiry: cardExpiry,
            cvv: cardCvv,
          }
        : undefined,
    )
      .then(() => {
        router.replace('/order-success');
      })
      .catch((error: unknown) => {
        const normalized = normalizeCheckoutSubmissionError(
          error instanceof Error ? error.message : '',
          contactInput,
        );
        if (hasCheckoutContactErrors(normalized.errors)) {
          setContactErrors(normalized.errors);
        }
        setOrderError(normalized.message);
      })
      .finally(() => setProcessing(false));
  };

  return (
    <View
      style={[styles.screen, { paddingBottom: keyboardInset }]}
      onLayout={(event) => {
        const nextHeight = event.nativeEvent.layout.height;
        setRootHeight((current) => (Math.abs(current - nextHeight) > 0.5 ? nextHeight : current));
      }}
    >
      <ScreenHeader title="Checkout" />
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text style={styles.selectionSummary}>
          {selectedCartLineCount} of {cart.length} cart items selected
        </Text>
        {selectedCartCount === 0 ? (
          <Text style={styles.warnMeta}>
            {cartCount === 0
              ? 'Your cart is empty. Add medicines before checkout.'
              : 'Select at least one item in your cart to check out.'}
          </Text>
        ) : cart.length > selectedCartLineCount ? (
          <Text style={styles.cardMeta}>
            Only selected items are included in this order. Unselected items stay in your cart after checkout.
          </Text>
        ) : null}

        <Text style={styles.section}>{isPickup ? 'Pickup store' : 'Deliver to'}</Text>
        {isPickup ? (
          <GlassCard intensity="strong" style={styles.card}>
            <View style={styles.homeIcon}>
              <Ionicons name="storefront" size={16} color={colors.accentDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{selectedStore?.name ?? 'Selected pharmacy'}</Text>
              <Text style={styles.cardMeta}>
                {selectedStore?.address ?? 'Store address'}
                {selectedStore?.openUntil ? ` Ã‚Â· Open until ${selectedStore.openUntil}` : ''}
              </Text>
            </View>
          </GlassCard>
        ) : (
          <Pressable
            onPress={() =>
              router.push(
                canDeliver && !addressReady
                  ? `/addresses?completeId=${encodeURIComponent(address.id)}&returnTo=Checkout`
                  : '/addresses',
              )
            }
          >
            <GlassCard intensity="strong" style={styles.card}>
              <View style={styles.homeIcon}>
                <Ionicons name="home" size={16} color={colors.accentDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>
                  {canDeliver ? address.label : 'Add delivery address'}
                </Text>
                <Text style={styles.cardMeta}>
                  {!canDeliver
                    ? 'Required for Express/Standard. Without it, only Store Pickup works Ã¢â‚¬â€ and pickup is not assigned to riders.'
                    : address.line}
                </Text>
                {canDeliver && !addressReady ? (
                  <Text style={styles.warnMeta}>
                    Incomplete Ã¢â‚¬â€ tap to complete {missingAddressFields(address).join(', ')}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.change}>{canDeliver ? (addressReady ? 'Change' : 'Complete') : 'Add'}</Text>
            </GlassCard>
          </Pressable>
        )}

        <Text style={styles.section}>{isPickup ? 'Pickup contact' : 'Contact details'}</Text>
        <View
          onLayout={(event) => {
            contactCardYRef.current = event.nativeEvent.layout.y;
          }}
        >
        <GlassCard intensity="strong" style={[styles.card, styles.cardColumn]}>
          <Text style={styles.cardMeta}>
            {isPickup
              ? 'Name and phone for the pharmacy to verify pickup'
              : 'Name and phone for the delivery recipient. Leave blank to use your saved details.'}
          </Text>
          <Text style={styles.fieldLabel}>Name</Text>
          <TextInput
            value={contactUi.nameValue}
            onChangeText={(value) => {
              setPickupName(value);
              clearContactError('name');
            }}
            onFocus={() => {
              focusedInputSectionRef.current = 'contact';
            }}
            placeholder={contactUi.namePlaceholder}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, contactErrors.name ? styles.inputError : null]}
            autoCapitalize="words"
            textContentType="name"
          />
          {contactErrors.name ? <Text style={styles.fieldError}>{contactErrors.name}</Text> : null}
          <Text style={styles.fieldLabel}>Phone Number</Text>
          <TextInput
            value={contactUi.phoneValue}
            onChangeText={(value) => {
              setPickupPhone(value);
              clearContactError('phone');
            }}
            onFocus={() => {
              focusedInputSectionRef.current = 'contact';
            }}
            placeholder={contactUi.phonePlaceholder}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, contactErrors.phone ? styles.inputError : null]}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
          />
          {contactErrors.phone ? <Text style={styles.fieldError}>{contactErrors.phone}</Text> : null}
        </GlassCard>
        </View>

        {!isPickup && addressReady && canDeliver ? (
          <>
            <Text style={styles.section}>Nearby pharmacies that can deliver</Text>
            <Text style={styles.cardMeta}>
              Delivery is limited to pharmacies within {deliveryRadiusKm} km of your selected
              address. Stores outside this range remain browsable but cannot be selected for
              delivery or checkout.
            </Text>
            {nearbyStatus === 'idle' || nearbyStatus === 'loading' ? <Text style={styles.cardMeta}>Checking coverageÃ¢â‚¬Â¦</Text> : null}
            {nearbyStatus === 'unavailable' ||
            (nearbyStatus === 'ready' && eligibleNearby.length === 0) ? (
              <>
                <Text style={styles.warnMeta}>
                  {nearbyMessage ||
                    `No pharmacy can deliver to this address within ${deliveryRadiusKm} km.`}
                </Text>
                <Text style={styles.cardMeta}>
                  Delivery is limited to a {deliveryRadiusKm} km radius from your selected
                  address. Change the address or choose Store Pickup.
                </Text>
              </>
            ) : null}
            {nearbyStatus === 'error' ? (
              <>
                <Text style={styles.warnMeta}>{nearbyMessage || 'Coverage check failed.'}</Text>
                <Text style={styles.cardMeta}>
                  Delivery is only available from pharmacies within {deliveryRadiusKm} km of
                  your selected address. Retry or choose Store Pickup.
                </Text>
              </>
            ) : null}
            {nearbyStatus === 'ready' && nearbyMessage ? (
              <Text style={styles.cardMeta}>{nearbyMessage}</Text>
            ) : null}
            {eligibleNearby.map((store) => {
              const isSelected = store.id === selectedStoreId;
              return (
                <Pressable
                  key={store.id}
                  style={{ marginBottom: spacing.sm }}
                  onPress={() => {
                    if (store.canFulfillAll) {
                      void selectStoreForCheckout(store.id).catch((error: unknown) => {
                        setOrderError(
                          error instanceof Error
                            ? error.message
                            : 'Could not switch to the selected pharmacy',
                        );
                      });
                    } else {
                      // Partial coverage: do not remap/drop other stores' lines.
                      preferCheckoutStoreId(store.id);
                    }
                  }}
                >
                  <GlassCard
                    intensity="strong"
                    style={[
                      styles.card,
                      styles.cardColumn,
                      isSelected && styles.storeSelected,
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{store.name}</Text>
                      <Text style={styles.change}>
                        {isSelected
                          ? 'Selected'
                          : store.distanceKm != null
                            ? `${store.distanceKm} km`
                            : 'Nearby'}
                      </Text>
                    </View>
                    <Text style={styles.cardMeta}>
                      Fee {formatMoney(store.deliveryFee)} Ã‚Â· ETA ~{store.etaMinutes} min
                      {store.openUntil ? ` Ã‚Â· Open until ${store.openUntil}` : ''}
                    </Text>
                    {!store.canFulfillAll ? (
                      <Text style={styles.warnMeta}>Some cart items may ship from another pharmacy</Text>
                    ) : null}
                  </GlassCard>
                </Pressable>
              );
            })}
            {nearbyStatus === 'unavailable' || nearbyStatus === 'error' ? (
              <View style={{ gap: 8, marginBottom: spacing.md }}>
                <PrimaryButton
                  label="Retry coverage check"
                  onPress={() => void refreshNearbyStores({ force: true })}
                />
              </View>
            ) : null}
          </>
        ) : null}

        <Text style={styles.section}>Delivery</Text>
        <View style={styles.deliveryRow}>
          {deliveryOptions.map((option) => {
            const selected = option.id === selectedDeliveryId;
            return (
              <Pressable
                key={option.id}
                onPress={() => setSelectedDeliveryId(option.id)}
                style={styles.deliveryPressable}
              >
                <GlassCard
                  intensity="soft"
                  style={[styles.deliveryCard, selected && styles.deliverySelected]}
                >
                  <View style={styles.deliveryInfo}>
                    <Text style={styles.deliveryTitle}>
                      {option.title}
                      {option.highlighted ? ' âš¡' : ''}
                    </Text>
                    <Text style={styles.cardMeta}>
                      {quote && option.id === selectedDeliveryId && quote.etaMinutes
                        ? `About ${quote.etaMinutes} min`
                        : option.eta}
                    </Text>
                  </View>
                  <View style={styles.deliveryPriceWrap}>
                    <Text style={styles.free}>
                      {quote
                        ? option.id === selectedDeliveryId
                          ? formatMoney(quote.deliveryCharge)
                          : option.priceLabel
                        : option.priceLabel}
                    </Text>
                    <Text style={selected ? styles.deliverySelectedText : styles.deliveryChooseText}>
                      {selected ? 'SELECTED' : 'TAP TO SELECT'}
                    </Text>
                  </View>
                </GlassCard>
              </Pressable>
            );
          })}
        </View>

        {checkoutPlan?.split ? (
          <GlassCard intensity="strong" style={[styles.card, styles.cardColumn, styles.cardGap]}>
            <Text style={styles.cardTitle}>Split across pharmacies</Text>
            <Text style={styles.cardMeta}>{checkoutPlan.message}</Text>
            {checkoutPlan.stores.map((store) => (
              <View key={store.storeId} style={styles.splitBlock}>
                <Text style={styles.cardTitle}>{store.storeName}</Text>
                {store.items.map((item) => (
                  <Text key={item.productId} style={styles.cardMeta}>
                    {item.quantity}Ãƒâ€” {item.name} Ã‚Â· {formatMoney(item.lineTotal)}
                  </Text>
                ))}
                <Text style={styles.cardMeta}>
                  Delivery {formatMoney(store.deliveryCharge)} Ã‚Â· ETA ~{store.etaMinutes} min Ã‚Â· Store total{' '}
                  {formatMoney(store.total)}
                </Text>
              </View>
            ))}
            <Text style={styles.cardTitle}>Combined {formatMoney(checkoutPlan.combinedTotal)}</Text>
            <Pressable
              onPress={() => setConfirmSplit(!confirmSplit)}
              style={[styles.confirmRow, confirmSplit && styles.confirmOn]}
            >
              <Ionicons
                name={confirmSplit ? 'checkbox' : 'square-outline'}
                size={20}
                color={confirmSplit ? colors.accentDark : colors.textSecondary}
              />
              <Text style={styles.cardMeta}>I confirm placing one order per pharmacy</Text>
            </Pressable>
          </GlassCard>
        ) : null}

        {quote?.requiresPrescription ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.cardMeta}>
              {prescriptionNumber
                ? `Using verified prescription ${prescriptionNumber}`
                : 'Prescription medicines need pharmacist verification before place order.'}
            </Text>
            {!prescriptionNumber ? (
              <PrimaryButton
                label="Upload Prescription"
                variant="outline"
                onPress={() => router.push('/scan')}
              />
            ) : null}
          </View>
        ) : null}
        {quoteError && !checkoutPlan?.split ? (
          <Text style={styles.errorText}>
            {quoteError}
            {/outside working hours|currently closed|not accepting/i.test(quoteError)
              ? ' Orders can only be placed while the selected pharmacy is open and accepting orders.'
              : ''}
          </Text>
        ) : null}
        {selectedCartCount === 0 ? (
          <Text style={styles.cardMeta}>
            {cartCount === 0
              ? 'Cart is empty. Add medicines before checkout.'
              : 'No items selected. Go back to your cart and select at least one item to check out.'}
          </Text>
        ) : null}

        <Text style={styles.section}>Charges</Text>
        <GlassCard intensity="strong" style={[styles.card, styles.cardColumn, styles.chargesCard]}>
          <View style={styles.chargeRow}>
            <Text style={styles.cardMeta}>Products</Text>
            <Text style={styles.cardTitle}>{formatMoney(quote?.productSubtotal ?? total)}</Text>
          </View>
          <View style={styles.chargeRow}>
            <Text style={styles.cardMeta}>Delivery</Text>
            <Text style={styles.cardTitle}>{formatMoney(quote?.deliveryCharge ?? 0)}</Text>
          </View>
          <View style={styles.chargeRow}>
            <Text style={styles.cardMeta}>Service</Text>
            <Text style={styles.cardTitle}>{formatMoney(quote?.serviceCharge ?? 0)}</Text>
          </View>
          {quote && quote.bfpCharge > 0 ? (
            <View style={styles.chargeRow}>
              <Text style={styles.cardMeta}>BFP</Text>
              <Text style={styles.cardTitle}>{formatMoney(quote.bfpCharge)}</Text>
            </View>
          ) : null}
          <View style={[styles.chargeRow, styles.totalChargeRow]}>
            <Text style={styles.totalChargeLabel}>Total</Text>
            <Text style={styles.cardTitle}>{formatMoney(quote?.total ?? total)}</Text>
          </View>
        </GlassCard>

        <Text style={styles.section}>Payment</Text>
        <Text style={styles.paymentHint}>
          Cash on Delivery creates an unpaid order. Debit and Credit use the backend TEST MODE simulator Ã¢â‚¬â€
          no real card charge and no live gateway credentials.
        </Text>
        {paymentMethods.map((method) => {
          const selected = method.id === selectedPaymentId;
          return (
            <Pressable key={method.id} onPress={() => setSelectedPaymentId(method.id)}>
              <GlassCard intensity="soft" style={[styles.paymentCard, selected && styles.paymentCardSelected]}>
                <View
                  style={[
                    styles.payBadge,
                    method.type === 'cod' ? styles.codBadge : styles.visa,
                  ]}
                >
                  <Text
                    style={[
                      styles.payBadgeText,
                      method.type !== 'cod' && { color: '#1A237E' },
                    ]}
                  >
                    {paymentBadgeLabel(method.type)}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.paymentLabel}>
                    {method.label}
                    {method.detail ? ` ${method.detail}` : ''}
                  </Text>
                  {selected ? (
                    <Text style={styles.paymentCaption}>{paymentMethodCaption(method.label)}</Text>
                  ) : null}
                </View>
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
              </GlassCard>
            </Pressable>
          );
        })}

        {needsCardForm ? (
          <GlassCard intensity="strong" style={[styles.card, styles.cardColumn, styles.cardForm]}>
            <Text style={styles.cardTitle}>TEST MODE card details</Text>
            <Text style={styles.cardMeta}>{testCardHint}</Text>
            <TextInput
              style={styles.input}
              placeholder="Cardholder name"
              placeholderTextColor={colors.textSecondary}
              value={cardholderName}
              onChangeText={setCardholderName}
              onFocus={() => {
                focusedInputSectionRef.current = 'card';
              }}
              autoCapitalize="words"
            />
            <TextInput
              style={styles.input}
              placeholder="Card number"
              placeholderTextColor={colors.textSecondary}
              keyboardType="number-pad"
              value={cardNumber}
              onChangeText={setCardNumber}
              onFocus={() => {
                focusedInputSectionRef.current = 'card';
              }}
            />
            <View style={styles.cardRow}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="MM/YY"
                placeholderTextColor={colors.textSecondary}
                value={cardExpiry}
                onChangeText={setCardExpiry}
                onFocus={() => {
                  focusedInputSectionRef.current = 'card';
                }}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="CVV"
                placeholderTextColor={colors.textSecondary}
                keyboardType="number-pad"
                secureTextEntry
                value={cardCvv}
                onChangeText={setCardCvv}
                onFocus={() => {
                  focusedInputSectionRef.current = 'card';
                }}
              />
            </View>
            <Pressable
              onPress={() => {
                const card = successTestCard || {
                  number: '4111111111111111',
                  expiryHint: '12/30',
                  cvvHint: '123',
                };
                setCardholderName((prev) => (prev.trim() ? prev : 'TEST CARDHOLDER'));
                setCardNumber(card.number);
                setCardExpiry(card.expiryHint);
                setCardCvv(card.cvvHint);
                setOrderError('');
              }}
            >
              <Text style={styles.fillTestCard}>Use success test card</Text>
            </Pressable>
          </GlassCard>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {orderError ? (
          <Text style={[styles.errorText, styles.footerError]}>{orderError}</Text>
        ) : null}
        <View style={styles.footerRow}>
          <View style={styles.footerSummary}>
            <Text style={styles.footerMeta}>
              {selectedCartCount} selected item{selectedCartCount === 1 ? '' : 's'} ·{' '}
              {delivery?.title ?? 'Delivery'}
            </Text>
            <Text style={styles.footerTotal}>{formatMoney(quote?.total ?? total)}</Text>
          </View>
          <PrimaryButton
            label={
              processing
                ? needsCardForm
                  ? 'Paying…'
                  : 'Processing...'
                : selectedCartCount === 0
                  ? cartCount === 0
                    ? 'Cart is empty'
                    : 'Select items in cart'
                  : !isPickup && !canDeliver
                    ? 'Add address'
                    : !isPickup && !addressReady
                      ? 'Complete address'
                      : coverageBlocksCheckout
                        ? coverageChecking
                          ? 'Checking coverage...'
                          : 'Delivery unavailable'
                        : quoteBlocking
                          ? 'Fix charges first'
                          : needsCardForm && !cardReady
                            ? 'Enter test card'
                            : needsCardForm
                              ? 'Pay & place order'
                              : isPickup
                                ? 'Place pickup order'
                                : 'Place Order'
            }
            loading={processing}
            disabled={
              processing ||
              selectedCartCount === 0 ||
              quoteBlocking ||
              (!isPickup && !canDeliver) ||
              (!isPickup && !addressReady) ||
              (needsCardForm && !cardReady)
            }
            onPress={onPay}
            style={styles.footerButton}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  selectionSummary: {
    marginTop: spacing.md,
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  section: {
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  cardColumn: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  cardGap: {
    gap: 10,
  },
  chargesCard: {
    gap: 12,
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
  },
  totalChargeRow: {
    marginTop: 8,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 12,
    borderTopWidth: 0,
    borderRadius: 14,
    backgroundColor: colors.accentSoft,
  },
  totalChargeLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  cardForm: {
    flexDirection: 'column',
    alignItems: 'stretch',
    marginTop: spacing.md,
    gap: 10,
  },
  cardRow: {
    flexDirection: 'row',
    gap: 10,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.borderGlass,
    borderRadius: radii.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    backgroundColor: colors.glassStrong,
  },
  inputError: {
    borderColor: '#B42318',
  },
  fieldLabel: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  fieldError: {
    marginTop: 2,
    color: '#B42318',
    fontSize: 12,
    fontWeight: '600',
  },
  chargeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    minHeight: 30,
    gap: 12,
  },
  homeIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontWeight: '700',
    color: colors.text,
  },
  cardMeta: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 13,
  },
  warnMeta: {
    marginTop: 6,
    color: '#B42318',
    fontSize: 12,
    fontWeight: '600',
  },
  errorText: {
    marginTop: 6,
    color: '#B42318',
    fontSize: 13,
    fontWeight: '600',
  },
  change: {
    color: colors.accentDark,
    fontWeight: '700',
  },
  deliveryRow: {
    flexDirection: 'column',
    gap: 10,
  },
  deliveryPressable: {
    width: '100%',
  },
  deliveryCard: {
    width: '100%',
    minHeight: 76,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.glassStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  deliverySelected: {
    borderColor: colors.primary,
    backgroundColor: colors.accentSoft,
  },
  deliveryInfo: {
    flex: 1,
    minWidth: 0,
  },
  deliveryTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: colors.text,
  },
  deliveryPriceWrap: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 90,
  },
  free: {
    fontSize: 14,
    lineHeight: 19,
    color: colors.accentDark,
    fontWeight: '800',
  },
  deliverySelectedText: {
    marginTop: 5,
    fontSize: 9,
    letterSpacing: 0.7,
    fontWeight: '900',
    color: colors.primary,
  },
  deliveryChooseText: {
    marginTop: 5,
    fontSize: 9,
    letterSpacing: 0.5,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  paymentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 76,
    padding: 14,
    marginBottom: spacing.md,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.glassStrong,
  },
  paymentCardSelected: {
    borderColor: colors.primary,
    borderWidth: 2,
    backgroundColor: colors.accentSoft,
  },
  payBadge: {
    minWidth: 52,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  codBadge: {
    backgroundColor: colors.primary,
  },
  visa: {
    backgroundColor: '#E8EEFF',
  },
  payBadgeText: {
    color: colors.primaryContrast,
    fontWeight: '800',
    fontSize: 11,
  },
  paymentHint: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  paymentLabel: {
    fontWeight: '600',
    color: colors.text,
  },
  paymentCaption: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  fillTestCard: {
    color: colors.accentDark,
    fontWeight: '700',
    fontSize: 13,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#C7C7CC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.primary,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  footerError: {
    marginTop: 0,
    marginBottom: spacing.sm,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerSummary: {
    flexShrink: 1,
    minWidth: 0,
    marginRight: 16,
  },
  footerButton: {
    flex: 1,
    minWidth: 132,
  },
  footerMeta: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  footerTotal: {
    marginTop: 2,
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  storeSelected: {
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  splitBlock: {
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.backgroundAlt,
  },
  confirmOn: {
    backgroundColor: colors.accentSoft,
  },
});





