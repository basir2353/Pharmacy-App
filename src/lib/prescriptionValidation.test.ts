import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PRESCRIPTION_FORMAT_ERROR,
  PRESCRIPTION_MAX_BYTES,
  PRESCRIPTION_PICKER_ERROR,
  PRESCRIPTION_TOO_LARGE_ERROR,
  PRESCRIPTION_UNREADABLE_ERROR,
  preparePrescriptionImageUpload,
  prescriptionFileExtension,
  prescriptionPickerErrorMessage,
  prescriptionUploadErrorMessage,
  validatePrescriptionImageAsset,
  verifyPrescriptionImageReadable,
} from './prescriptionValidation.ts';

test('rejects missing asset or missing uri', () => {
  assert.equal(validatePrescriptionImageAsset(null), 'Could not read the selected image.');
  assert.equal(validatePrescriptionImageAsset({}), 'Could not read the selected image.');
});

test('rejects non-image MIME types', () => {
  assert.equal(
    validatePrescriptionImageAsset({ uri: 'file:///rx.pdf', type: 'application/pdf' }),
    'Choose an image file (JPG, PNG, or WebP).',
  );
});

test('rejects files larger than 5 MB', () => {
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///rx.jpg',
      type: 'image/jpeg',
      fileSize: PRESCRIPTION_MAX_BYTES + 1,
    }),
    'Image is too large. Choose a photo under 5 MB.',
  );
});

test('accepts valid image within 5 MB', () => {
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///rx.jpg',
      type: 'image/jpeg',
      fileSize: 1024 * 500,
    }),
    null,
  );
});

test('accepts a file exactly at the 5 MB limit and ignores unknown sizes', () => {
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///rx.jpg',
      type: 'image/jpeg',
      fileSize: PRESCRIPTION_MAX_BYTES,
    }),
    null,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///rx.png',
      type: 'image/png',
      fileSize: Number.NaN,
    }),
    null,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///rx.webp',
      type: 'image/webp',
      fileSize: null,
    }),
    null,
  );
});

test('accepts supported JPEG, PNG, and WebP formats with matching extensions', () => {
  const validCases: Array<[string, string]> = [
    ['image/jpeg', 'rx.jpg'],
    ['image/jpeg', 'rx.jpeg'],
    ['image/jpeg', 'rx.JPG'],
    ['image/jpg', 'rx.jpg'],
    ['image/png', 'rx.png'],
    ['image/png', 'rx.PNG'],
    ['image/webp', 'rx.webp'],
  ];
  for (const [type, fileName] of validCases) {
    assert.equal(
      validatePrescriptionImageAsset({
        uri: `file:///cache/${fileName}`,
        type,
        fileName,
        fileSize: 1024,
      }),
      null,
      `${type} ${fileName} should be accepted`,
    );
  }
});

test('rejects unsupported image formats and non-image MIME types', () => {
  for (const type of [
    'image/gif',
    'image/bmp',
    'image/heic',
    'image/svg+xml',
    'application/pdf',
    'text/plain',
    'application/octet-stream',
  ]) {
    assert.equal(
      validatePrescriptionImageAsset({
        uri: 'file:///cache/rx.jpg',
        type,
        fileName: 'rx.jpg',
      }),
      PRESCRIPTION_FORMAT_ERROR,
      `${type} should be rejected`,
    );
  }
});

test('rejects unsupported extensions and MIME/extension mismatches', () => {
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rx.pdf',
      type: 'image/jpeg',
      fileName: 'rx.pdf',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rx.jpg',
      type: 'image/jpeg',
      fileName: 'rx.pdf',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rx.png',
      type: 'image/jpeg',
      fileName: 'rx.png',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rx.gif',
      type: 'image/jpeg',
      fileName: 'rx.gif',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rx.jpg',
      type: 'image/png',
      fileName: 'rx.jpg',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
});

test('rejects assets where neither MIME nor extension identifies a supported format', () => {
  assert.equal(
    validatePrescriptionImageAsset({ uri: 'content://media/external/images/1234' }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'content://media/external/images/1234',
      fileName: 'photo',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'content://media/external/images/1234',
      fileName: 'photo.bin',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
});

test('validates a supported extension when MIME is missing and handles extensionless filenames', () => {
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'content://media/external/images/1234',
      fileName: 'rx.png',
    }),
    null,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rx.jpg',
      type: 'image/jpeg',
    }),
    null,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'content://media/external/images/1234',
      type: 'image/png',
      fileName: 'prescription',
    }),
    null,
  );
});

test('accepts picker-normalized HEIC files and rejects unconverted HEIC files', () => {
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rn_image_picker_lib_temp_a.jpg',
      type: 'image/jpeg',
      fileName: 'IMG_1234.HEIC',
    }),
    null,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rn_image_picker_lib_temp_a.jpg',
      fileName: 'IMG_1234.HEIC',
    }),
    null,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/IMG_1234.heic',
      type: 'image/heic',
      fileName: 'IMG_1234.HEIC',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/IMG_1234.heic',
      type: 'image/jpeg',
      fileName: 'IMG_1234.HEIC',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    validatePrescriptionImageAsset({
      uri: 'file:///cache/rn_image_picker_lib_temp_a.jpg',
      type: 'image/png',
      fileName: 'IMG_1234.HEIC',
    }),
    PRESCRIPTION_FORMAT_ERROR,
  );
});

test('prescriptionFileExtension extracts lowercase extensions without query strings', () => {
  assert.equal(prescriptionFileExtension('file:///cache/rx.JPG?t=1'), '.jpg');
  assert.equal(prescriptionFileExtension('C:\\fakepath\\scan.jpeg'), '.jpeg');
  assert.equal(prescriptionFileExtension('rx'), '');
  assert.equal(prescriptionFileExtension(''), '');
  assert.equal(prescriptionFileExtension(null), '');
});

test('verifyPrescriptionImageReadable returns metadata errors without probing', async () => {
  let probed = false;
  const error = await verifyPrescriptionImageReadable(
    { uri: 'file:///rx.pdf', type: 'application/pdf', fileName: 'rx.pdf' },
    async () => {
      probed = true;
      return { width: 100, height: 100 };
    },
  );
  assert.equal(error, PRESCRIPTION_FORMAT_ERROR);
  assert.equal(probed, false);
});

test('verifyPrescriptionImageReadable rejects missing assets without probing', async () => {
  let probed = false;
  const error = await verifyPrescriptionImageReadable(null, async () => {
    probed = true;
    return { width: 100, height: 100 };
  });
  assert.equal(error, 'Could not read the selected image.');
  assert.equal(probed, false);
});

test('verifyPrescriptionImageReadable rejects files the image decoder cannot read', async () => {
  const asset = {
    uri: 'file:///cache/rx.jpg',
    type: 'image/jpeg',
    fileName: 'rx.jpg',
  };
  assert.equal(
    await verifyPrescriptionImageReadable(asset, async () => {
      throw new Error('decode failed');
    }),
    PRESCRIPTION_UNREADABLE_ERROR,
  );
  assert.equal(
    await verifyPrescriptionImageReadable(asset, async () => ({ width: 0, height: 0 })),
    PRESCRIPTION_UNREADABLE_ERROR,
  );
  assert.equal(
    await verifyPrescriptionImageReadable(asset, async () => ({ width: 800, height: 600 })),
    null,
  );
});

test('preparePrescriptionImageUpload builds safe filenames and MIME types', () => {
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'file:///cache/rx.jpg',
      fileName: 'rx.jpg',
      mimeType: 'image/jpeg',
    }),
    {
      imageUri: 'file:///cache/rx.jpg',
      fileName: 'rx.jpg',
      mimeType: 'image/jpeg',
    },
  );
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'file:///cache/rx',
      fileName: '',
      mimeType: 'image/png',
    }),
    {
      imageUri: 'file:///cache/rx',
      fileName: 'prescription.png',
      mimeType: 'image/png',
    },
  );
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'file:///cache/rn_image_picker_lib_temp_a.jpg',
      fileName: 'IMG_1234.HEIC',
      mimeType: 'image/jpeg',
    }),
    {
      imageUri: 'file:///cache/rn_image_picker_lib_temp_a.jpg',
      fileName: 'IMG_1234.jpg',
      mimeType: 'image/jpeg',
    },
  );
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'file:///cache/rx.jpg',
      fileName: 'C:\\fakepath\\rx.jpg',
      mimeType: 'image/jpeg',
    }),
    {
      imageUri: 'file:///cache/rx.jpg',
      fileName: 'rx.jpg',
      mimeType: 'image/jpeg',
    },
  );
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'file:///cache/rx.png',
      fileName: 'rx.png',
    }),
    {
      imageUri: 'file:///cache/rx.png',
      fileName: 'rx.png',
      mimeType: 'image/png',
    },
  );
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'file:///cache/rx.jpg',
    }),
    {
      imageUri: 'file:///cache/rx.jpg',
      fileName: 'prescription.jpg',
      mimeType: 'image/jpeg',
    },
  );
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'content://media/external/images/1234',
      fileName: 'scan',
      mimeType: 'image/webp',
    }),
    {
      imageUri: 'content://media/external/images/1234',
      fileName: 'scan.webp',
      mimeType: 'image/webp',
    },
  );
  assert.deepEqual(
    preparePrescriptionImageUpload({
      imageUri: 'file:///cache/rx.jpg',
      fileName: 'rx.jpeg',
      mimeType: 'image/jpg',
    }),
    {
      imageUri: 'file:///cache/rx.jpg',
      fileName: 'rx.jpeg',
      mimeType: 'image/jpeg',
    },
  );
});

test('prescriptionPickerErrorMessage maps native picker errors to clear messages', () => {
  assert.equal(
    prescriptionPickerErrorMessage('Unsupported file type'),
    PRESCRIPTION_FORMAT_ERROR,
  );
  assert.equal(
    prescriptionPickerErrorMessage('Permission denied'),
    'Allow photo access to choose a prescription image.',
  );
  assert.equal(prescriptionPickerErrorMessage(''), PRESCRIPTION_PICKER_ERROR);
  assert.equal(prescriptionPickerErrorMessage(null), PRESCRIPTION_PICKER_ERROR);
  assert.equal(
    prescriptionPickerErrorMessage('Could not copy selected file.'),
    'Could not copy selected file.',
  );
});

test('prescriptionUploadErrorMessage surfaces backend errors and maps transport/size failures', () => {
  assert.equal(
    prescriptionUploadErrorMessage(
      new Error('Photo is too small or unclear. Retake with better lighting.'),
    ),
    'Photo is too small or unclear. Retake with better lighting.',
  );
  assert.equal(
    prescriptionUploadErrorMessage(new Error('Network request failed')),
    'Could not reach Hera. Check your connection and try again.',
  );
  assert.equal(
    prescriptionUploadErrorMessage(new Error('API timeout (http://10.0.2.2:4000/prescriptions)')),
    'Could not reach Hera. Check your connection and try again.',
  );
  assert.equal(
    prescriptionUploadErrorMessage(new Error('File too large')),
    PRESCRIPTION_TOO_LARGE_ERROR,
  );
  assert.equal(
    prescriptionUploadErrorMessage(new Error('Request failed (413)')),
    PRESCRIPTION_TOO_LARGE_ERROR,
  );
  assert.equal(
    prescriptionUploadErrorMessage(new Error('')),
    'Could not upload prescription. Please try again.',
  );
  assert.equal(
    prescriptionUploadErrorMessage('unexpected', 'Could not replace image. Please try again.'),
    'Could not replace image. Please try again.',
  );
  assert.equal(
    prescriptionUploadErrorMessage(new Error('Server error. Please try again.'), 'fallback'),
    'Server error. Please try again.',
  );
});
