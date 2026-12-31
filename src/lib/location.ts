import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';

import { LocationError, mapLocationFailure } from './locationErrors';

export type DeviceCoords = {
  latitude: number;
  longitude: number;
};

export async function requestLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const fine = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    {
      title: 'Location permission',
      message: 'Hera needs your location for delivery address and live rider tracking.',
      buttonPositive: 'Allow',
      buttonNegative: 'Deny',
    },
  );
  if (fine === PermissionsAndroid.RESULTS.GRANTED) return true;
  const coarse = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
  );
  return coarse === PermissionsAndroid.RESULTS.GRANTED;
}

function mapGeoError(error: { code: number; message?: string }) {
  return mapLocationFailure(error.code, error.message);
}

export function getCurrentPosition(
  timeoutMs = 15000,
  maximumAge = 10000,
  enableHighAccuracy = true,
): Promise<DeviceCoords> {
  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (error) => reject(mapGeoError(error)),
      {
        enableHighAccuracy,
        timeout: timeoutMs,
        maximumAge,
      },
    );
  });
}

export async function getDeviceLocation(options?: {
  forceFresh?: boolean;
  timeoutMs?: number;
}): Promise<DeviceCoords> {
  const allowed = await requestLocationPermission();
  if (!allowed) {
    throw new LocationError('LOCATION_PERMISSION_DENIED');
  }
  const maximumAge = options?.forceFresh ? 0 : 10000;
  const timeoutMs = options?.timeoutMs ?? (options?.forceFresh ? 12000 : 15000);
  try {
    return await getCurrentPosition(timeoutMs, maximumAge, true);
  } catch (err) {
    // Manual refresh: fall back to network/coarse location if GPS fix is slow indoors.
    if (options?.forceFresh && err instanceof LocationError && err.code === 'LOCATION_TIMEOUT') {
      return getCurrentPosition(8000, 5000, false);
    }
    throw err;
  }
}
