import Ionicons from 'react-native-vector-icons/Ionicons';
import { router } from '@/navigation/router';
import type { RootStackParamList } from '@/navigation/types';
import { useFocusEffect, useRoute, type RouteProp } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useApp } from '@/context/AppContext';
import { isAddressComplete, missingAddressFields } from '@/lib/addressComplete';
import {
  ADDRESS_REVERSE_NO_RESULTS_MESSAGE,
  ADDRESS_SEARCH_NO_RESULTS_MESSAGE,
  classifyAddressLookupError,
} from '@/lib/addressLookupErrors';
import {
  addressToDraft,
  applyCoordsToDraft,
  applyPlaceToDraft,
  buildAddressInput,
  clearDraftLocation,
  emptyAddressDraft,
  placeFromMapResult,
  validCoordinatePair,
  type AddressDraft,
} from '@/lib/addressDraft';
import { reverseGeocodeAddress, searchAddresses } from '@/lib/api';
import { getDeviceLocation } from '@/lib/location';
import { locationErrorMessage } from '@/lib/locationErrors';
import { consumePendingAddressMapResult } from '@/lib/pendingAddressMap';
import { colors, radii, shadows, spacing } from '@/theme';
import type { Address, GeocodedPlace } from '@/types';

export default function AddressesScreen() {
  const insets = useSafeAreaInsets();
  const route = useRoute<RouteProp<RootStackParamList, 'Addresses'>>();
  const completeId = route.params?.completeId;
  const returnTo = route.params?.returnTo;
  const {
    addresses,
    selectedAddressId,
    setSelectedAddressId,
    refreshAddresses,
    addAddress,
    editAddress,
    removeAddress,
    setDefaultAddress,
  } = useApp();

  const [form, setForm] = useState<AddressDraft>(emptyAddressDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodedPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchRetryToken, setSearchRetryToken] = useState(0);
  const gpsRequestId = useRef(0);

  const cancelPendingGps = useCallback(() => {
    gpsRequestId.current += 1;
    setLocating(false);
  }, []);

  const openComplete = useCallback((item: Address) => {
    cancelPendingGps();
    setSelectedAddressId(item.id);
    setEditingId(item.id);
    setForm(addressToDraft(item));
    setInfo(
      missingAddressFields(item).length
        ? `Complete missing: ${missingAddressFields(item).join(', ')}.`
        : 'Review and save this address.',
    );
    setError('');
  }, [cancelPendingGps, setSelectedAddressId]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void refreshAddresses()
        .then((list) => {
          if (!active) return;
          if (completeId) {
            const target = list.find((row) => row.id === completeId);
            if (target && !isAddressComplete(target)) {
              openComplete(target);
              return;
            }
            if (target) setSelectedAddressId(target.id);
          }
        })
        .catch(() => undefined);
      const pending = consumePendingAddressMapResult();
      if (pending) {
        cancelPendingGps();
        const place = placeFromMapResult(pending);
        setForm((prev) =>
          applyPlaceToDraft(
            prev.label.trim() ? prev : { ...prev, label: 'Home' },
            place,
          ),
        );
        setInfo('Map location applied. Review details and save.');
        setError('');
      }
      return () => {
        active = false;
      };
    }, [refreshAddresses, completeId, openComplete, setSelectedAddressId, cancelPendingGps]),
  );

  useEffect(() => {
    const params = route.params;
    if (!params?.fromMap) return;
    const coords = validCoordinatePair(Number(params.latitude), Number(params.longitude));
    if (!coords) return;
    cancelPendingGps();
    setEditingId(null);
    const fallbackLine = [
      params.street,
      params.subCity,
      params.city,
      params.state,
      params.postalCode,
      params.country,
    ]
      .filter(Boolean)
      .join(', ');
    const place: GeocodedPlace = {
      displayName:
        params.line ||
        fallbackLine ||
        `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`,
      street: params.street ?? '',
      subCity: params.subCity ?? '',
      city: params.city ?? '',
      state: params.state ?? '',
      country: params.country ?? '',
      postalCode: params.postalCode ?? '',
      latitude: coords.latitude,
      longitude: coords.longitude,
    };
    setForm((prev) =>
      applyPlaceToDraft(prev.label.trim() ? prev : { ...prev, label: 'Home' }, place),
    );
    setInfo('Map location applied. Review details and save.');
    setError('');
  }, [route.params, cancelPendingGps]);

  useEffect(
    () => () => {
      // Ignore late GPS/reverse-geocode responses after the screen unmounts.
      gpsRequestId.current += 1;
    },
    [],
  );

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      setSearchError('');
      return;
    }
    let cancelled = false;
    setSearchResults([]);
    setSearching(true);
    setSearchError('');
    const timer = setTimeout(() => {
      void searchAddresses(q)
        .then((places) => {
          if (!cancelled) setSearchResults(places);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setSearchResults([]);
          setSearchError(classifyAddressLookupError(err, 'search').message);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, searchRetryToken]);

  const onSelectSearchPlace = (place: GeocodedPlace) => {
    cancelPendingGps();
    setForm((prev) => applyPlaceToDraft(prev, place));
    setSearchQuery('');
    setSearchResults([]);
    setSearching(false);
    setSearchError('');
    setError('');
    setInfo('Address selected. Review and complete house/recipient details, then save.');
  };

  const patch = (next: Partial<AddressDraft>) => {
    // Typing a location field takes over from any in-flight GPS lookup so a
    // late GPS response can never overwrite what the customer typed.
    if (
      next.street !== undefined ||
      next.area !== undefined ||
      next.city !== undefined ||
      next.state !== undefined ||
      next.country !== undefined
    ) {
      cancelPendingGps();
    }
    setForm((prev) => ({ ...prev, ...next }));
  };

  const validate = () => {
    if (!form.label.trim()) return 'Enter a label';
    const area = form.area.trim();
    const missing = missingAddressFields({
      id: editingId ?? 'new',
      label: form.label.trim(),
      line: form.line.trim(),
      recipientName: form.recipientName.trim(),
      houseNo: form.houseNo.trim(),
      street: form.street.trim(),
      area,
      subCity: area,
      city: form.city.trim(),
      state: form.state.trim(),
      country: form.country.trim(),
      postalCode: form.postalCode.trim(),
      landmark: form.landmark.trim(),
      phone: form.phone.trim(),
      deliveryInstructions: form.deliveryInstructions.trim(),
      latitude: form.latitude,
      longitude: form.longitude,
      isDefault: form.isDefault,
    });
    if (missing.length) return `Complete address details: ${missing.join(', ')}.`;
    return '';
  };

  const onSave = () => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setBusy(true);
    setError('');
    const payload = buildAddressInput(form, { forceDefault: addresses.length === 0 });
    const action = editingId ? editAddress(editingId, payload) : addAddress(payload);
    void action
      .then((saved) => {
        cancelPendingGps();
        setForm(emptyAddressDraft());
        setEditingId(null);
        setSelectedAddressId(saved.id);
        setInfo(editingId ? 'Address updated.' : 'Address saved.');
        if (returnTo === 'Checkout') {
          router.replace('/checkout');
          return;
        }
        router.back();
      })
      .catch((err: unknown) => {
        setError(classifyAddressLookupError(err, 'save').message);
      })
      .finally(() => setBusy(false));
  };

  const selectOrComplete = (item: Address) => {
    if (!isAddressComplete(item)) {
      openComplete(item);
      return;
    }
    cancelPendingGps();
    setSelectedAddressId(item.id);
    if (returnTo === 'Checkout') {
      router.replace('/checkout');
      return;
    }
    router.back();
  };

  const onUseCurrentLocation = () => {
    const requestId = ++gpsRequestId.current;
    setLocating(true);
    setError('');
    setInfo('');
    void getDeviceLocation()
      .then(async (coords) => {
        if (requestId !== gpsRequestId.current) return;
        let place: GeocodedPlace | null;
        try {
          place = await reverseGeocodeAddress(coords.latitude, coords.longitude);
        } catch (reverseError: unknown) {
          if (requestId !== gpsRequestId.current) return;
          const failure = classifyAddressLookupError(reverseError, 'reverse');
          if (failure.kind === 'outside_pakistan') {
            // Outside Pakistan: never keep an invalid pin or stale city text.
            setForm((prev) => clearDraftLocation(prev));
          }
          // Upstream/network failures must not fall back to a successful-looking pin-only capture.
          throw new Error(failure.message);
        }
        if (requestId !== gpsRequestId.current) return;
        if (place) {
          const resolvedPlace = place;
          setForm((prev) => applyPlaceToDraft(prev, resolvedPlace));
          setInfo('Current location applied. Review and save.');
          return;
        }
        // Genuine no-match: keep only the pin, never stale city data, and say so clearly.
        setForm((prev) => applyCoordsToDraft(prev, coords));
        setInfo(
          `${ADDRESS_REVERSE_NO_RESULTS_MESSAGE} Pin kept; add or search your street, area and city details.`,
        );
      })
      .catch((err: unknown) => {
        if (requestId !== gpsRequestId.current) return;
        setError(locationErrorMessage(err));
      })
      .finally(() => {
        if (requestId === gpsRequestId.current) setLocating(false);
      });
  };

  const openMap = () => {
    cancelPendingGps();
    const lat = form.latitude ?? undefined;
    const lng = form.longitude ?? undefined;
    const qs = new URLSearchParams();
    if (lat != null && lng != null) {
      qs.set('latitude', String(lat));
      qs.set('longitude', String(lng));
    }
    if (returnTo === 'Checkout') qs.set('returnTo', 'Checkout');
    const suffix = qs.toString() ? `?${qs}` : '';
    router.push(`/addresses/map${suffix}`);
  };

  return (
    <View style={[styles.screen, { paddingBottom: Math.max(insets.bottom, 16) }]}>
      <ScreenHeader title="Delivery address" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.section}>Saved addresses</Text>
        {addresses.length === 0 ? (
          <Text style={styles.empty}>No saved address yet. Add one below.</Text>
        ) : (
          addresses.map((item) => {
            const selected = item.id === selectedAddressId;
            const complete = isAddressComplete(item);
            return (
              <View key={item.id} style={[styles.card, shadows.soft, selected && styles.cardSelected]}>
                <Pressable style={styles.cardMain} onPress={() => selectOrComplete(item)}>
                  <View style={styles.homeIcon}>
                    <Ionicons name="home" size={16} color={colors.accentDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleRow}>
                      <Text style={styles.cardTitle}>{item.label}</Text>
                      {item.isDefault ? <Text style={styles.badge}>Default</Text> : null}
                      {selected ? <Text style={styles.badgeSelected}>Selected</Text> : null}
                    </View>
                    <Text style={styles.cardMeta}>{item.line}</Text>
                    {!complete ? (
                      <Text style={styles.coordsWarn}>
                        Missing {missingAddressFields(item).join(', ')} — tap to complete
                      </Text>
                    ) : item.latitude != null && item.longitude != null ? (
                      <Text style={styles.coords}>
                        {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                      </Text>
                    ) : (
                      <Text style={styles.coordsWarn}>No map pin yet</Text>
                    )}
                  </View>
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
                  ) : null}
                </Pressable>
                <View style={styles.cardActions}>
                  <Pressable
                    onPress={() => {
                      cancelPendingGps();
                      setEditingId(item.id);
                      setForm(addressToDraft(item));
                      setInfo('Editing address');
                      setError('');
                    }}
                  >
                    <Text style={styles.link}>Edit</Text>
                  </Pressable>
                  {!item.isDefault ? (
                    <Pressable
                      onPress={() => {
                        void setDefaultAddress(item.id).catch((err: unknown) => {
                          setError(err instanceof Error ? err.message : 'Could not set default');
                        });
                      }}
                    >
                      <Text style={styles.link}>Set default</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => {
                      void removeAddress(item.id).catch((err: unknown) => {
                        setError(err instanceof Error ? err.message : 'Could not delete address');
                      });
                    }}
                  >
                    <Text style={[styles.link, { color: colors.danger }]}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}

        <Text style={styles.section}>{editingId ? 'Edit address' : 'Add new address'}</Text>
        <View style={[styles.form, shadows.soft]}>
          <Text style={styles.fieldLabel}>Search address</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search area, street, city, or full address"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            autoCorrect={false}
            style={styles.input}
          />
          <Text style={styles.hint}>
            Type an area, street, city or full address and select a result to set its map pin. GPS is
            not required.
          </Text>
          {searching ? (
            <View style={styles.searchStatus}>
              <ActivityIndicator color={colors.accentDark} />
              <Text style={styles.hint}>Searching addresses in Pakistan…</Text>
            </View>
          ) : null}
          {searchError ? (
            <View style={styles.errorRow}>
              <Text style={[styles.error, { flex: 1 }]}>{searchError}</Text>
              <Pressable
                onPress={() => setSearchRetryToken((value) => value + 1)}
                disabled={searching}
              >
                <Text style={styles.link}>Try again</Text>
              </Pressable>
            </View>
          ) : null}
          {searchResults.length > 0 ? (
            <View style={styles.results}>
              {searchResults.map((place, index) => (
                <Pressable
                  key={`${place.latitude},${place.longitude},${index}`}
                  style={styles.resultRow}
                  onPress={() => onSelectSearchPlace(place)}
                >
                  <Ionicons name="location-outline" size={16} color={colors.accentDark} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.resultTitle}>
                      {place.displayName ||
                        [place.street, place.subCity, place.city, place.state, place.country]
                          .filter(Boolean)
                          .join(', ') ||
                        `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`}
                    </Text>
                    <Text style={styles.resultMeta}>
                      {[place.street, place.subCity, place.city, place.state, place.postalCode]
                        .filter(Boolean)
                        .join(' · ') || 'Tap to use this location'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {searchQuery.trim().length >= 2 && !searching && !searchError && searchResults.length === 0 ? (
            <Text style={styles.hint}>{ADDRESS_SEARCH_NO_RESULTS_MESSAGE}</Text>
          ) : null}

          <View style={styles.tools}>
            <Pressable style={styles.toolBtn} onPress={onUseCurrentLocation} disabled={locating || busy}>
              {locating ? (
                <ActivityIndicator color={colors.accentDark} />
              ) : (
                <>
                  <Ionicons name="navigate-outline" size={16} color={colors.accentDark} />
                  <Text style={styles.toolText}>Use current location</Text>
                </>
              )}
            </Pressable>
            <Pressable style={styles.toolBtn} onPress={openMap} disabled={busy}>
              <Ionicons name="map-outline" size={16} color={colors.accentDark} />
              <Text style={styles.toolText}>Choose on map</Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>
            Current location is optional. You can also search or pick the location on the map without
            granting GPS permission.
          </Text>

          <Text style={styles.fieldLabel}>Label</Text>
          <TextInput
            value={form.label}
            onChangeText={(label) => patch({ label })}
            placeholder="Home, Work, Other"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Recipient name</Text>
          <TextInput
            value={form.recipientName}
            onChangeText={(recipientName) => patch({ recipientName })}
            placeholder="Who receives this order"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>House / flat no.</Text>
          <TextInput
            value={form.houseNo}
            onChangeText={(houseNo) => patch({ houseNo })}
            placeholder="House, flat, or building number"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Street</Text>
          <TextInput
            value={form.street}
            onChangeText={(street) => patch({ street })}
            placeholder="Street name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Area / neighbourhood</Text>
          <TextInput
            value={form.area}
            onChangeText={(area) => patch({ area })}
            placeholder="Block, sector, or neighbourhood"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>City</Text>
          <TextInput
            value={form.city}
            onChangeText={(city) => patch({ city })}
            placeholder="City"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>State / province</Text>
          <TextInput
            value={form.state}
            onChangeText={(state) => patch({ state })}
            placeholder="e.g. Punjab, Sindh, Islamabad Capital Territory"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            style={styles.input}
          />
          <Text style={styles.hint}>
            Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, Islamabad Capital Territory, Gilgit-Baltistan, or Azad Jammu &amp; Kashmir
          </Text>

          <Text style={styles.fieldLabel}>Country</Text>
          <TextInput
            value={form.country}
            onChangeText={(country) => patch({ country })}
            placeholder="Pakistan"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            style={styles.input}
          />
          <Text style={styles.hint}>Pakistan only</Text>

          <Text style={styles.fieldLabel}>Landmark</Text>
          <TextInput
            value={form.landmark}
            onChangeText={(landmark) => patch({ landmark })}
            placeholder="Nearby landmark"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>Delivery instructions</Text>
          <TextInput
            value={form.deliveryInstructions}
            onChangeText={(deliveryInstructions) => patch({ deliveryInstructions })}
            placeholder="Gate code, building color, notes for rider"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.area]}
          />

          <Text style={styles.fieldLabel}>Phone</Text>
          <TextInput
            value={form.phone}
            onChangeText={(phone) => patch({ phone })}
            placeholder="Pakistani mobile number"
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            style={styles.input}
          />

          <Pressable
            style={styles.defaultRow}
            onPress={() => patch({ isDefault: !form.isDefault })}
          >
            <Ionicons
              name={form.isDefault ? 'checkbox' : 'square-outline'}
              size={20}
              color={form.isDefault ? colors.accentDark : colors.textMuted}
            />
            <Text style={styles.defaultText}>Set as default delivery address</Text>
          </Pressable>

          {form.latitude != null && form.longitude != null ? (
            <Text style={styles.coords}>
              Pin: {form.latitude.toFixed(5)}, {form.longitude.toFixed(5)}
            </Text>
          ) : (
            <Text style={styles.coordsWarn}>No coordinates yet — use map or current location for accurate delivery.</Text>
          )}

          {info ? <Text style={styles.info}>{info}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <PrimaryButton
            label={busy ? 'Saving…' : editingId ? 'Save changes' : 'Save address'}
            loading={busy}
            onPress={onSave}
            style={{ marginTop: 8 }}
          />
          {editingId ? (
            <Pressable
              onPress={() => {
                setEditingId(null);
                setForm(emptyAddressDraft());
                setInfo('');
              }}
              style={{ marginTop: 8, alignItems: 'center' }}
            >
              <Text style={styles.link}>Cancel edit</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 40 },
  section: {
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  empty: { color: colors.textSecondary, marginBottom: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
    gap: 10,
  },
  cardSelected: { borderColor: colors.borderStrong },
  cardMain: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  homeIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  cardTitle: { fontWeight: '700', color: colors.text },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accentDark,
    backgroundColor: colors.accentSoft,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeSelected: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text,
    backgroundColor: colors.backgroundAlt,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  cardMeta: { marginTop: 2, color: colors.textSecondary, fontSize: 13 },
  coords: { marginTop: 4, color: colors.textMuted, fontSize: 12 },
  coordsWarn: { marginTop: 4, color: colors.warning, fontSize: 12, fontWeight: '600' },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  link: { color: colors.accentDark, fontWeight: '700', fontSize: 13 },
  form: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.lg, gap: 8 },
  searchStatus: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  results: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  resultTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },
  resultMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  tools: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  toolBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.lg,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 8,
  },
  toolText: { color: colors.accentDark, fontWeight: '700', fontSize: 12 },
  fieldLabel: { marginTop: 4, fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  hint: { marginTop: -2, fontSize: 12, color: colors.textMuted },
  input: {
    minHeight: 48,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  area: { minHeight: 88, textAlignVertical: 'top' },
  defaultRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  defaultText: { color: colors.text, fontWeight: '600', fontSize: 14 },
  info: { color: colors.accentDark, fontSize: 13, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
