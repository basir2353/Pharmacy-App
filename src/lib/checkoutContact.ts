import { normalizePakistanMobile } from './addressComplete';

export type CheckoutDeliveryType = 'standard' | 'express' | 'pickup' | string;

export type CheckoutContactInput = {
  deliveryType: CheckoutDeliveryType;
  enteredName?: string | null;
  enteredPhone?: string | null;
  addressRecipientName?: string | null;
  addressPhone?: string | null;
  profileName?: string | null;
  profilePhone?: string | null;
};

export type CheckoutContact = {
  /** Raw input values, preserved exactly while the user types or retries. */
  enteredName: string;
  enteredPhone: string;
  /** Effective recipient values used for validation and checkout submission. */
  name: string;
  phone: string;
  isPickup: boolean;
};

export type CheckoutContactErrors = {
  name?: string;
  phone?: string;
};

export type CheckoutContactUiState = {
  showFields: boolean;
  showNameField: boolean;
  showPhoneField: boolean;
  nameValue: string;
  phoneValue: string;
  namePlaceholder: string;
  phonePlaceholder: string;
  effective: CheckoutContact;
};

/** Matches the backend pickup contact phone rule. */
const CONTACT_PHONE_PATTERN = /^[+]?[\d\s()-]{8,24}$/;

function trimmed(value: string | null | undefined): string {
  return String(value ?? '').trim();
}

/**
 * Resolve the recipient contact shown/submitted at checkout.
 * Precedence:
 * - entered checkout values always win
 * - delivery addresses supply saved recipient name/phone
 * - profile name/phone are the final fallback (pickup and incomplete delivery data)
 */
export function resolveCheckoutContact(input: CheckoutContactInput): CheckoutContact {
  const isPickup = input.deliveryType === 'pickup';
  const enteredName = String(input.enteredName ?? '');
  const enteredPhone = String(input.enteredPhone ?? '');
  const savedName = isPickup ? '' : trimmed(input.addressRecipientName);
  const savedPhone = isPickup ? '' : trimmed(input.addressPhone);

  return {
    enteredName,
    enteredPhone,
    name: trimmed(enteredName) || savedName || trimmed(input.profileName),
    phone: trimmed(enteredPhone) || savedPhone || trimmed(input.profilePhone),
    isPickup,
  };
}

/**
 * Checkout name/phone inputs stay mounted for every delivery type and state.
 * Keeping them available guarantees missing contact data can always be entered,
 * including after sign-in, retries, or a failed order submission.
 */
export function buildCheckoutContactUiState(input: CheckoutContactInput): CheckoutContactUiState {
  const effective = resolveCheckoutContact(input);
  const saved = resolveCheckoutContact({
    ...input,
    enteredName: '',
    enteredPhone: '',
  });

  return {
    showFields: true,
    showNameField: true,
    showPhoneField: true,
    nameValue: effective.enteredName,
    phoneValue: effective.enteredPhone,
    namePlaceholder: saved.name || 'Your name',
    phonePlaceholder: saved.phone || 'Phone number',
    effective,
  };
}

export function validateCheckoutContact(
  contact: Pick<CheckoutContact, 'name' | 'phone'>,
  deliveryType: CheckoutDeliveryType = 'pickup',
): CheckoutContactErrors {
  const name = trimmed(contact.name);
  const phone = trimmed(contact.phone);
  const errors: CheckoutContactErrors = {};

  if (!name) {
    errors.name = 'Name is required';
  } else if (name.length < 2) {
    errors.name = 'Name must be at least 2 characters';
  }

  if (!phone) {
    errors.phone = 'Phone number is required';
  } else if (!CONTACT_PHONE_PATTERN.test(phone)) {
    errors.phone = 'Enter a valid phone number';
  } else if (deliveryType !== 'pickup' && !normalizePakistanMobile(phone)) {
    errors.phone = 'Enter a valid Pakistani mobile number';
  }

  return errors;
}

export function hasCheckoutContactErrors(errors: CheckoutContactErrors): boolean {
  return Boolean(errors.name || errors.phone);
}

export function formatCheckoutContactError(errors: CheckoutContactErrors): string {
  return [errors.name, errors.phone].filter(Boolean).join('. ');
}

function isGenericValidationMessage(message: string): boolean {
  const text = trimmed(message).toLowerCase();
  if (!text) return true;
  if (text === 'required' || text === 'invalid' || text === 'invalid input') return true;
  return (
    /^required\b/.test(text) ||
    /^invalid input\b/.test(text) ||
    /^expected .* received /.test(text) ||
    /^string must contain\b/.test(text) ||
    /^too small\b/.test(text) ||
    /^number must be\b/.test(text) ||
    /^must be at least\b/.test(text)
  );
}

function mentionsContactField(message: string): boolean {
  return /\b(recipientname|recipientphone|pickupcontact|phone number|phone|name)\b/i.test(message);
}

/**
 * Turn backend/Zod generic "Required" errors into actionable field-specific
 * messages. Unrelated server errors pass through untouched.
 */
export function normalizeCheckoutSubmissionError(
  rawMessage: string,
  input: CheckoutContactInput,
): { message: string; errors: CheckoutContactErrors } {
  const text = trimmed(rawMessage) || 'Could not place the order';
  const contact = resolveCheckoutContact(input);
  const errors = validateCheckoutContact(contact, input.deliveryType);
  const hasErrors = hasCheckoutContactErrors(errors);
  const generic = isGenericValidationMessage(text);
  const contactSpecific = mentionsContactField(text) && hasErrors;

  if (generic || contactSpecific) {
    if (hasErrors) {
      return { message: formatCheckoutContactError(errors), errors };
    }
    return {
      message:
        'Some required order details are missing. Review your delivery address and contact details, then try again.',
      errors: {},
    };
  }

  return { message: text, errors: {} };
}
