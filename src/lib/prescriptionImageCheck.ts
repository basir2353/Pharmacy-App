import { Image } from 'react-native';

import {
  verifyPrescriptionImageReadable,
  type PrescriptionAssetInput,
} from './prescriptionValidation';

const IMAGE_PROBE_TIMEOUT_MS = 5000;

export function probeLocalImageSize(
  uri: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Image check timed out'));
    }, IMAGE_PROBE_TIMEOUT_MS);
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };

    Image.getSize(
      uri,
      (width, height) => finish(() => resolve({ width, height })),
      (error) => finish(() => reject(error)),
    );
  });
}

export function checkPrescriptionImageAsset(
  asset: PrescriptionAssetInput | null | undefined,
): Promise<string | null> {
  return verifyPrescriptionImageReadable(asset, probeLocalImageSize);
}
