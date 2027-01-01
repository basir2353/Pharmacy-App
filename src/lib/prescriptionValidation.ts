export const PRESCRIPTION_MAX_BYTES = 5 * 1024 * 1024;

export const PRESCRIPTION_FORMAT_ERROR = 'Choose an image file (JPG, PNG, or WebP).';
export const PRESCRIPTION_UNREADABLE_ERROR =
  'That file could not be read as an image. Choose a JPG, PNG, or WebP photo.';
export const PRESCRIPTION_TOO_LARGE_ERROR = 'Image is too large. Choose a photo under 5 MB.';
export const PRESCRIPTION_PICKER_ERROR = 'Could not open your photo library. Please try again.';
export const PRESCRIPTION_PERMISSION_ERROR = 'Allow photo access to choose a prescription image.';

export const PRESCRIPTION_MIME_EXTENSIONS: Readonly<Record<string, readonly string[]>> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/jpg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const CANONICAL_EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// The image picker converts HEIC/HEIF photos to JPEG by default while keeping
// the original gallery display name. Their cached upload file is a real JPEG.
const CONVERTIBLE_HEIF_EXTENSIONS = new Set(['.heic', '.heif']);

export type PrescriptionAssetInput = {
  uri?: string | null;
  type?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

export type PrescriptionImageSize = {
  width: number;
  height: number;
};

export type PrescriptionImageProbe = (uri: string) => Promise<PrescriptionImageSize>;

export type PrescriptionPreparedUpload = {
  imageUri: string;
  fileName: string;
  mimeType: string;
};

function normalizeMime(value: unknown): string {
  return String(value ?? '').split(';')[0].trim().toLowerCase();
}

export function prescriptionFileExtension(name?: string | null): string {
  const clean = String(name ?? '').trim().split(/[?#]/)[0] ?? '';
  const base = clean.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot).toLowerCase();
}

function isAllowedMime(mime: string): boolean {
  return Object.prototype.hasOwnProperty.call(PRESCRIPTION_MIME_EXTENSIONS, mime);
}

function isAllowedExtension(ext: string): boolean {
  return Object.prototype.hasOwnProperty.call(MIME_BY_EXTENSION, ext);
}

function extensionMatchesMime(ext: string, mime: string): boolean {
  return (PRESCRIPTION_MIME_EXTENSIONS[mime] ?? []).includes(ext);
}

/**
 * Validates selected prescription image metadata against the formats Hera
 * accepts (JPG/JPEG, PNG, WebP) and the backend's 5 MB multer limit.
 */
export function validatePrescriptionImageAsset(
  asset: PrescriptionAssetInput | null | undefined,
): string | null {
  if (!asset?.uri) {
    return 'Could not read the selected image.';
  }

  const mime = normalizeMime(asset.type);
  const uriExt = prescriptionFileExtension(asset.uri);
  const fileNameExt = prescriptionFileExtension(asset.fileName);

  if (mime && !isAllowedMime(mime)) {
    return PRESCRIPTION_FORMAT_ERROR;
  }
  if (uriExt && !isAllowedExtension(uriExt)) {
    return PRESCRIPTION_FORMAT_ERROR;
  }

  const heicNormalized =
    CONVERTIBLE_HEIF_EXTENSIONS.has(fileNameExt) &&
    isAllowedExtension(uriExt) &&
    (!mime || extensionMatchesMime(uriExt, mime));
  if (fileNameExt && !isAllowedExtension(fileNameExt) && !heicNormalized) {
    return PRESCRIPTION_FORMAT_ERROR;
  }

  const resolvedMime =
    mime ||
    MIME_BY_EXTENSION[uriExt] ||
    (isAllowedExtension(fileNameExt) ? MIME_BY_EXTENSION[fileNameExt] : '');
  if (!resolvedMime) {
    return PRESCRIPTION_FORMAT_ERROR;
  }
  if (uriExt && !extensionMatchesMime(uriExt, resolvedMime)) {
    return PRESCRIPTION_FORMAT_ERROR;
  }
  if (
    fileNameExt &&
    !CONVERTIBLE_HEIF_EXTENSIONS.has(fileNameExt) &&
    !extensionMatchesMime(fileNameExt, resolvedMime)
  ) {
    return PRESCRIPTION_FORMAT_ERROR;
  }
  if (CONVERTIBLE_HEIF_EXTENSIONS.has(fileNameExt) && !heicNormalized) {
    return PRESCRIPTION_FORMAT_ERROR;
  }

  if (
    typeof asset.fileSize === 'number' &&
    Number.isFinite(asset.fileSize) &&
    asset.fileSize > PRESCRIPTION_MAX_BYTES
  ) {
    return PRESCRIPTION_TOO_LARGE_ERROR;
  }

  return null;
}

/**
 * Confirms that a file the platform image decoder can actually read is an
 * image, not just a renamed non-image document with image metadata.
 */
export async function verifyPrescriptionImageReadable(
  asset: PrescriptionAssetInput | null | undefined,
  probe: PrescriptionImageProbe,
): Promise<string | null> {
  const metadataError = validatePrescriptionImageAsset(asset);
  if (metadataError) return metadataError;

  try {
    const size = await probe(String(asset?.uri));
    if (!size || !(size.width > 0) || !(size.height > 0)) {
      return PRESCRIPTION_UNREADABLE_ERROR;
    }
    return null;
  } catch {
    return PRESCRIPTION_UNREADABLE_ERROR;
  }
}

/**
 * Builds a safe multipart filename/MIME pair for an already-validated image.
 * Prevents picker-normalized HEIC files from being uploaded with a .heic name
 * and gives extension-less files an extension that matches their MIME type.
 */
export function preparePrescriptionImageUpload(input: {
  imageUri?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
}): PrescriptionPreparedUpload {
  const imageUri = String(input.imageUri ?? '').trim();
  const providedMime = normalizeMime(input.mimeType);
  const fileNameExt = prescriptionFileExtension(input.fileName);
  const uriExt = prescriptionFileExtension(imageUri);
  const resolvedMime =
    (isAllowedMime(providedMime) ? providedMime : '') ||
    MIME_BY_EXTENSION[isAllowedExtension(uriExt) ? uriExt : ''] ||
    (isAllowedExtension(fileNameExt) ? MIME_BY_EXTENSION[fileNameExt] : '') ||
    'image/jpeg';
  // Normalize the non-standard image/jpg alias so stores and vision APIs
  // receive the canonical MIME type they expect.
  const mimeType = resolvedMime === 'image/jpg' ? 'image/jpeg' : resolvedMime;
  const canonicalExt = CANONICAL_EXTENSION_BY_MIME[mimeType] ?? '.jpg';
  const rawName = String(input.fileName ?? '').trim();
  const baseName = (rawName.split(/[\\/]/).pop() ?? '').trim();

  if (!baseName) {
    return { imageUri, fileName: `prescription${canonicalExt}`, mimeType };
  }

  const ext = prescriptionFileExtension(baseName);
  if (!ext) {
    return { imageUri, fileName: `${baseName}${canonicalExt}`, mimeType };
  }

  if (CONVERTIBLE_HEIF_EXTENSIONS.has(ext) || !extensionMatchesMime(ext, mimeType)) {
    const stem = baseName.slice(0, baseName.length - ext.length) || 'prescription';
    return { imageUri, fileName: `${stem}${canonicalExt}`, mimeType };
  }

  return { imageUri, fileName: baseName, mimeType };
}

/**
 * Turns image-picker failures (for example an unsupported file type reported
 * by the native picker) into customer-readable messages.
 */
export function prescriptionPickerErrorMessage(message?: string | null): string {
  const raw = String(message ?? '').trim();
  if (/unsupported file type|not an image|invalid.*(?:image|file) type/i.test(raw)) {
    return PRESCRIPTION_FORMAT_ERROR;
  }
  if (/permission/i.test(raw)) {
    return PRESCRIPTION_PERMISSION_ERROR;
  }
  return raw || PRESCRIPTION_PICKER_ERROR;
}

/**
 * Turns API/transport failures into customer-readable messages without hiding
 * backend validation errors (for example: photo too small or unclear).
 */
export function prescriptionUploadErrorMessage(
  error: unknown,
  fallback = 'Could not upload prescription. Please try again.',
): string {
  const raw = error instanceof Error ? error.message.trim() : '';
  if (!raw) return fallback;
  if (/file too large|limit_file_size|payload too large|request failed \(413\)/i.test(raw)) {
    return PRESCRIPTION_TOO_LARGE_ERROR;
  }
  if (
    /network request failed|failed to connect|network error|api timeout|internet connection appears to be offline/i.test(
      raw,
    )
  ) {
    return 'Could not reach Hera. Check your connection and try again.';
  }
  return raw;
}
