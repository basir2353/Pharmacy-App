import { router } from '@/navigation/router';
import type { RootStackParamList } from '@/navigation/types';
import { useRoute, type RouteProp } from '@react-navigation/native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import WebView from 'react-native-webview';

import { ScreenHeader } from '@/components/ScreenHeader';
import {
  ADDRESS_REVERSE_NO_RESULTS_MESSAGE,
  ADDRESS_SEARCH_NO_RESULTS_MESSAGE,
  classifyAddressLookupError,
} from '@/lib/addressLookupErrors';
import { reverseGeocodeAddress, searchAddresses } from '@/lib/api';
import { validCoordinatePair } from '@/lib/addressDraft';
import { getDeviceLocation } from '@/lib/location';
import { locationErrorMessage } from '@/lib/locationErrors';
import { setPendingAddressMapResult } from '@/lib/pendingAddressMap';
import { colors, radii, shadows, spacing } from '@/theme';
import type { GeocodedPlace } from '@/types';

type MapMessage =
  | { type: 'ready' }
  | { type: 'coords'; latitude: number; longitude: number }
  | { type: 'error'; message: string };

type Coords = { latitude: number; longitude: number };

type ResolvedPin = {
  latitude: number;
  longitude: number;
  place: GeocodedPlace | null;
};

/** Neutral country-level view used only when no saved pin coordinates exist. */
const PAKISTAN_VIEW = { latitude: 30.3753, longitude: 69.3451, zoom: 5 };

function buildMapHtml(
  initialLat: number,
  initialLng: number,
  initialZoom: number,
  markerLat: number | null,
  markerLng: number | null,
) {
  const initialMarkerJs =
    markerLat != null && markerLng != null
      ? `setMarker(${markerLat}, ${markerLng}, false);`
      : '';
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin:0; padding:0; height:100%; width:100%; background:#EEEDE9; }
    .drop-pin-wrap { background: transparent; border: none; }
    .drop-pin {
      font-size: 32px; line-height: 32px; text-align: center;
      filter: drop-shadow(0 2px 4px rgba(0,0,0,.35));
    }
    .hint {
      position:absolute; left:12px; right:12px; bottom:16px; z-index:1000;
      background:rgba(255,255,255,.92); border-radius:14px; padding:10px 12px;
      font:600 13px/1.3 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif; color:#131315;
      text-align:center; box-shadow:0 6px 16px rgba(0,0,0,.08);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="hint">Tap the map or drag the pin to set your location</div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function () {
      function post(payload) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }
      try {
        var map = L.map('map', { zoomControl: true, attributionControl: true })
          .setView([${initialLat}, ${initialLng}], ${initialZoom});
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap'
        }).addTo(map);
        var marker = null;
        var pinIcon = L.divIcon({
          className: 'drop-pin-wrap',
          html: '<div class="drop-pin">📍</div>',
          iconSize: [32, 32],
          iconAnchor: [16, 30]
        });
        function emit(latlng) {
          post({ type: 'coords', latitude: latlng.lat, longitude: latlng.lng });
        }
        function setMarker(lat, lng, center) {
          if (!marker) {
            marker = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map);
            marker.on('dragend', function () {
              emit(marker.getLatLng());
            });
          } else {
            marker.setLatLng([lat, lng]);
          }
          if (center) map.setView([lat, lng], Math.max(map.getZoom(), 16));
        }
        ${initialMarkerJs}
        map.on('click', function (e) {
          setMarker(e.latlng.lat, e.latlng.lng, false);
          emit(e.latlng);
        });
        window.setMapLocation = function (lat, lng) {
          setMarker(lat, lng, true);
        };
        window.setMapCenter = window.setMapLocation;
        post({ type: 'ready' });
      } catch (err) {
        post({ type: 'error', message: String(err && err.message ? err.message : err) });
      }
    })();
  </script>
</body>
</html>`;
}

export default function AddressMapScreen() {
  const insets = useSafeAreaInsets();
  const route = useRoute<RouteProp<RootStackParamList, 'AddressMap'>>();
  const webRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const paramLat = route.params?.latitude;
  const paramLng = route.params?.longitude;
  const initialCoords = validCoordinatePair(paramLat, paramLng);
  const [coords, setCoords] = useState<Coords | null>(initialCoords);
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [mapReady, setMapReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodedPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchSettled, setSearchSettled] = useState(false);
  const [pinNotice, setPinNotice] = useState('');
  const reverseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reverseRequestId = useRef(0);
  const confirmRequestId = useRef(0);
  const gpsRequestId = useRef(0);
  const searchRequestId = useRef(0);
  const resolvedPinRef = useRef<ResolvedPin | null>(null);

  // Build the WebView document once so pin dragging never reloads the map.
  const initialHtml = useMemo(
    () =>
      buildMapHtml(
        initialCoords?.latitude ?? PAKISTAN_VIEW.latitude,
        initialCoords?.longitude ?? PAKISTAN_VIEW.longitude,
        initialCoords ? 16 : PAKISTAN_VIEW.zoom,
        initialCoords?.latitude ?? null,
        initialCoords?.longitude ?? null,
      ),
    // Intentionally based on the initial route params only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const scheduleReverse = (latitude: number, longitude: number) => {
    if (reverseTimer.current) clearTimeout(reverseTimer.current);
    // Any pin change invalidates a "Use this pin" confirmation that was in flight.
    confirmRequestId.current += 1;
    const requestId = ++reverseRequestId.current;
    setLoading(true);
    setError('');
    setPinNotice('');
    setPreview(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
    resolvedPinRef.current = { latitude, longitude, place: null };
    reverseTimer.current = setTimeout(() => {
      void reverseGeocodeAddress(latitude, longitude)
        .then((place) => {
          if (requestId !== reverseRequestId.current) return;
          resolvedPinRef.current = { latitude, longitude, place };
          if (place?.displayName) {
            setPreview(place.displayName);
          } else if (!place) {
            setPinNotice(`${ADDRESS_REVERSE_NO_RESULTS_MESSAGE} Move the pin or search for a place.`);
          }
        })
        .catch((err: unknown) => {
          if (requestId !== reverseRequestId.current) return;
          resolvedPinRef.current = { latitude, longitude, place: null };
          setError(classifyAddressLookupError(err, 'reverse').message);
        })
        .finally(() => {
          if (requestId === reverseRequestId.current) setLoading(false);
        });
    }, 350);
  };

  useEffect(() => {
    if (initialCoords) scheduleReverse(initialCoords.latitude, initialCoords.longitude);
    return () => {
      if (reverseTimer.current) clearTimeout(reverseTimer.current);
      reverseRequestId.current += 1;
      confirmRequestId.current += 1;
      gpsRequestId.current += 1;
      searchRequestId.current += 1;
    };
    // Never request GPS on mount: map/search selection works without permission.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMessage = (event: { nativeEvent: { data: string } }) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as MapMessage;
      if (data.type === 'ready') {
        setMapReady(true);
        return;
      }
      if (data.type === 'error') {
        setError(data.message || 'Map failed to load');
        return;
      }
      if (data.type === 'coords') {
        const next = validCoordinatePair(data.latitude, data.longitude);
        if (!next) return;
        // A map tap/drag supersedes any in-flight GPS lookup.
        gpsRequestId.current += 1;
        setLocating(false);
        setCoords(next);
        scheduleReverse(next.latitude, next.longitude);
      }
    } catch {
      setError('Invalid map message');
    }
  };

  const runPlaceSearch = () => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchError('Type at least 2 characters to search.');
      return;
    }
    const requestId = ++searchRequestId.current;
    setSearching(true);
    setSearchError('');
    setSearchSettled(false);
    setSearchResults([]);
    void searchAddresses(q)
      .then((places) => {
        if (requestId !== searchRequestId.current) return;
        setSearchResults(places);
        setSearchSettled(true);
      })
      .catch((err: unknown) => {
        if (requestId !== searchRequestId.current) return;
        setSearchResults([]);
        setSearchSettled(false);
        setSearchError(classifyAddressLookupError(err, 'search').message);
      })
      .finally(() => {
        if (requestId === searchRequestId.current) setSearching(false);
      });
  };

  const selectSearchResult = (place: GeocodedPlace) => {
    const next = validCoordinatePair(place.latitude, place.longitude);
    if (!next) {
      setSearchError('This search result has no valid map coordinates.');
      return;
    }
    if (reverseTimer.current) clearTimeout(reverseTimer.current);
    reverseRequestId.current += 1;
    confirmRequestId.current += 1;
    gpsRequestId.current += 1;
    searchRequestId.current += 1;
    setLocating(false);
    setCoords(next);
    setLoading(false);
    setError('');
    setPinNotice('');
    setPreview(
      place.displayName ||
        [place.street, place.subCity, place.city, place.state, place.postalCode, place.country]
          .filter(Boolean)
          .join(', ') ||
        `${next.latitude.toFixed(5)}, ${next.longitude.toFixed(5)}`,
    );
    resolvedPinRef.current = { latitude: next.latitude, longitude: next.longitude, place };
    setSearchResults([]);
    setSearchQuery('');
    setSearchError('');
    setSearchSettled(false);
    setSearching(false);
    webRef.current?.injectJavaScript(
      `window.setMapLocation && window.setMapLocation(${next.latitude}, ${next.longitude}); true;`,
    );
  };

  const useCurrentLocation = () => {
    const requestId = ++gpsRequestId.current;
    setLocating(true);
    setError('');
    setPinNotice('');
    void getDeviceLocation()
      .then((position) => {
        if (requestId !== gpsRequestId.current) return;
        const next = validCoordinatePair(position.latitude, position.longitude);
        if (!next) {
          setError('Could not read a valid GPS location.');
          return;
        }
        setCoords(next);
        webRef.current?.injectJavaScript(
          `window.setMapLocation && window.setMapLocation(${next.latitude}, ${next.longitude}); true;`,
        );
        scheduleReverse(next.latitude, next.longitude);
      })
      .catch((err: unknown) => {
        if (requestId !== gpsRequestId.current) return;
        setError(locationErrorMessage(err));
      })
      .finally(() => {
        if (requestId === gpsRequestId.current) setLocating(false);
      });
  };

  const onConfirm = () => {
    if (!coords) {
      setError('Choose a location first: tap the map, search for a place, or use current location.');
      return;
    }
    // Confirm the pin shown now; a late GPS fix must not replace it mid-confirm.
    gpsRequestId.current += 1;
    setLocating(false);
    const confirmId = ++confirmRequestId.current;
    const chosen = coords;
    const cached = resolvedPinRef.current;
    const cachedPlace =
      cached && cached.latitude === chosen.latitude && cached.longitude === chosen.longitude
        ? cached.place
        : null;
    const saveResult = (place: GeocodedPlace) => {
      setPendingAddressMapResult({
        latitude: chosen.latitude,
        longitude: chosen.longitude,
        street: place.street ?? '',
        subCity: place.subCity ?? '',
        city: place.city ?? '',
        state: place.state ?? '',
        country: place.country ?? '',
        postalCode: place.postalCode ?? '',
        line:
          place.displayName ||
          [place.street, place.subCity, place.city, place.state, place.postalCode, place.country]
            .filter(Boolean)
            .join(', '),
      });
      router.back();
    };
    setLoading(true);
    setError('');
    setPinNotice('');
    void reverseGeocodeAddress(chosen.latitude, chosen.longitude)
      .then((place) => {
        if (confirmId !== confirmRequestId.current) return;
        const resolved = place ?? cachedPlace;
        if (!resolved) {
          setError(`${ADDRESS_REVERSE_NO_RESULTS_MESSAGE} Move the pin or search for a place.`);
          return;
        }
        saveResult(resolved);
      })
      .catch((err: unknown) => {
        if (confirmId !== confirmRequestId.current) return;
        if (cachedPlace) {
          saveResult(cachedPlace);
          return;
        }
        setError(classifyAddressLookupError(err, 'reverse').message);
      })
      .finally(() => {
        if (confirmId === confirmRequestId.current) setLoading(false);
      });
  };

  return (
    <View style={[styles.screen, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <ScreenHeader title="Choose on map" />
      <View style={styles.mapWrap}>
        {React.createElement(WebView as unknown as React.ComponentType<Record<string, unknown>>, {
          ref: webRef,
          originWhitelist: ['*'],
          source: { html: initialHtml },
          onMessage,
          javaScriptEnabled: true,
          domStorageEnabled: true,
          setSupportMultipleWindows: false,
          style: styles.map,
          onError: () => setError('Map failed to load. Check your internet connection.'),
          onHttpError: () => setError('Map tiles failed to load.'),
          geolocationEnabled: false,
        })}
        {!mapReady ? (
          <View style={styles.mapOverlay} pointerEvents="none">
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.overlayText}>Loading map…</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.sheet, shadows.soft]}>
        <Text style={styles.kicker}>Search place</Text>
        <View style={styles.searchRow}>
          <TextInput
            value={searchQuery}
            onChangeText={(value) => {
              setSearchQuery(value);
              setSearchSettled(false);
            }}
            onSubmitEditing={runPlaceSearch}
            placeholder="Search area, street, city, or place"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.searchInput}
          />
          <Pressable style={styles.searchBtn} onPress={runPlaceSearch} disabled={searching}>
            {searching ? (
              <ActivityIndicator color={colors.accentDark} />
            ) : (
              <Text style={styles.searchBtnText}>Search</Text>
            )}
          </Pressable>
        </View>
        {searchError ? <Text style={styles.error}>{searchError}</Text> : null}
        {searchSettled && !searching && !searchError && searchResults.length === 0 ? (
          <Text style={styles.noResults}>{ADDRESS_SEARCH_NO_RESULTS_MESSAGE}</Text>
        ) : null}
        {searchResults.length > 0 ? (
          <ScrollView
            style={styles.results}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {searchResults.map((place, index) => (
              <Pressable
                key={`${place.latitude},${place.longitude},${index}`}
                style={styles.resultRow}
                onPress={() => selectSearchResult(place)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.resultTitle} numberOfLines={2}>
                    {place.displayName ||
                      [place.street, place.subCity, place.city, place.state, place.country]
                        .filter(Boolean)
                        .join(', ')}
                  </Text>
                  <Text style={styles.resultMeta} numberOfLines={1}>
                    {[place.subCity, place.city, place.state]
                      .filter(Boolean)
                      .join(' · ') || 'Tap to move the pin here'}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <Text style={styles.kicker}>Selected location</Text>
        <Text style={styles.preview} numberOfLines={3}>
          {coords
            ? preview || `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
            : 'No pin yet — tap the map, search for an address, or use current location'}
        </Text>
        {pinNotice ? <Text style={styles.pinNotice}>{pinNotice}</Text> : null}
        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.kicker}>Finding address for pin…</Text>
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.row}>
          <Pressable style={styles.secondary} onPress={useCurrentLocation} disabled={locating || loading}>
            <Text style={styles.secondaryText}>{locating ? 'Locating…' : 'Use current location'}</Text>
          </Pressable>
          <Pressable style={styles.primary} onPress={onConfirm} disabled={loading || !coords}>
            {loading ? (
              <ActivityIndicator color={colors.primaryContrast} />
            ) : (
              <Text style={styles.primaryText}>Use this pin</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  mapWrap: { flex: 1, marginHorizontal: spacing.xl, borderRadius: radii.xl, overflow: 'hidden' },
  map: { flex: 1, backgroundColor: colors.backgroundAlt },
  mapOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(238,237,233,0.72)',
    gap: 8,
  },
  overlayText: { color: colors.textSecondary, fontWeight: '600' },
  sheet: {
    marginTop: spacing.md,
    marginHorizontal: spacing.xl,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: 8,
  },
  kicker: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  preview: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  pinNotice: { color: colors.warning, fontSize: 12, fontWeight: '600' },
  noResults: { color: colors.textSecondary, fontSize: 12 },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.lg,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  searchBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.lg,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: { color: colors.accentDark, fontWeight: '700', fontSize: 13 },
  results: {
    maxHeight: 150,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  resultRow: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  resultTitle: { color: colors.text, fontSize: 12, fontWeight: '700' },
  resultMeta: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  row: { flexDirection: 'row', gap: 8, marginTop: 4 },
  secondary: {
    flex: 1,
    backgroundColor: colors.accentSoft,
    borderRadius: radii.lg,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryText: { color: colors.accentDark, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  primary: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryText: { color: colors.primaryContrast, fontWeight: '700' },
});
