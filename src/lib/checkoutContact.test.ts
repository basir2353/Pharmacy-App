import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildCheckoutContactUiState,
  formatCheckoutContactError,
  hasCheckoutContactErrors,
  normalizeCheckoutSubmissionError,
  resolveCheckoutContact,
  validateCheckoutContact,
  type CheckoutContactInput,
} from './checkoutContact';

const baseInput: CheckoutContactInput = {
  deliveryType: 'express',
  enteredName: '',
  enteredPhone: '',
  addressRecipientName: 'Ayesha Khan',
  addressPhone: '03001234567',
  profileName: 'Ayesha Profile',
  profilePhone: '03007654321',
};

describe('checkout contact fields', () => {
  it('keeps Name and Phone Number fields renderable when contact data is missing', () => {
    const pickupWithoutProfile = buildCheckoutContactUiState({
      deliveryType: 'pickup',
      enteredName: '',
      enteredPhone: '',
      profileName: '',
      profilePhone: '',
    });
    assert.equal(pickupWithoutProfile.showFields, true);
    assert.equal(pickupWithoutProfile.showNameField, true);
    assert.equal(pickupWithoutProfile.showPhoneField, true);
    assert.equal(pickupWithoutProfile.namePlaceholder, 'Your name');
    assert.equal(pickupWithoutProfile.phonePlaceholder, 'Phone number');

    const deliveryWithoutAddress = buildCheckoutContactUiState({
      deliveryType: 'standard',
      enteredName: '',
      enteredPhone: '',
      addressRecipientName: '',
      addressPhone: '',
      profileName: '',
      profilePhone: '',
    });
    assert.equal(deliveryWithoutAddress.showFields, true);
    assert.equal(deliveryWithoutAddress.showNameField, true);
    assert.equal(deliveryWithoutAddress.showPhoneField, true);
  });

  it('keeps entered values after a failed submission / checkout retry', () => {
    const ui = buildCheckoutContactUiState({
      ...baseInput,
      enteredName: 'Bilal Ahmed',
      enteredPhone: '03211234567',
    });
    assert.equal(ui.nameValue, 'Bilal Ahmed');
    assert.equal(ui.phoneValue, '03211234567');
    assert.equal(ui.effective.name, 'Bilal Ahmed');
    assert.equal(ui.effective.phone, '03211234567');

    const retry = buildCheckoutContactUiState({
      ...baseInput,
      deliveryType: 'pickup',
      enteredName: ui.nameValue,
      enteredPhone: ui.phoneValue,
      profileName: '',
      profilePhone: '',
    });
    assert.equal(retry.nameValue, 'Bilal Ahmed');
    assert.equal(retry.phoneValue, '03211234567');
    assert.equal(retry.effective.name, 'Bilal Ahmed');
    assert.equal(retry.effective.phone, '03211234567');
  });

  it('falls back to profile contact for pickup when fields are blank', () => {
    const contact = resolveCheckoutContact({
      deliveryType: 'pickup',
      enteredName: '   ',
      enteredPhone: '',
      addressRecipientName: 'Address Name',
      addressPhone: '03009999999',
      profileName: 'Profile Name',
      profilePhone: '03001112222',
    });
    assert.equal(contact.name, 'Profile Name');
    assert.equal(contact.phone, '03001112222');
  });

  it('prefers delivery address recipient details over profile and manual overrides over both', () => {
    const fromAddress = resolveCheckoutContact(baseInput);
    assert.equal(fromAddress.name, 'Ayesha Khan');
    assert.equal(fromAddress.phone, '03001234567');

    const overridden = resolveCheckoutContact({
      ...baseInput,
      enteredName: 'Manual Name',
      enteredPhone: '03121234567',
    });
    assert.equal(overridden.name, 'Manual Name');
    assert.equal(overridden.phone, '03121234567');
  });

  it('returns field-specific errors for missing name and phone', () => {
    const errors = validateCheckoutContact({ name: '', phone: '' }, 'pickup');
    assert.equal(errors.name, 'Name is required');
    assert.equal(errors.phone, 'Phone number is required');
    const summary = formatCheckoutContactError(errors);
    assert.match(summary, /Name is required/);
    assert.match(summary, /Phone number is required/);
    assert.notEqual(summary.trim(), 'Required');
  });

  it('validates name length and phone format per delivery type', () => {
    assert.equal(
      validateCheckoutContact({ name: 'A', phone: '03001234567' }, 'pickup').name,
      'Name must be at least 2 characters',
    );
    assert.equal(
      validateCheckoutContact({ name: 'Ayesha', phone: '123' }, 'pickup').phone,
      'Enter a valid phone number',
    );
    assert.equal(
      validateCheckoutContact({ name: 'Ayesha', phone: '+1 234 567 890' }, 'standard').phone,
      'Enter a valid Pakistani mobile number',
    );
    assert.deepEqual(
      validateCheckoutContact({ name: 'Ayesha', phone: '+923001234567' }, 'standard'),
      {},
    );
    assert.deepEqual(validateCheckoutContact({ name: 'Ayesha', phone: '+1 234 567 890' }, 'pickup'), {});
  });

  it('reports missing fields after profile/login data is unavailable', () => {
    const errors = validateCheckoutContact(
      resolveCheckoutContact({
        deliveryType: 'pickup',
        profileName: '',
        profilePhone: '',
      }),
      'pickup',
    );
    assert.equal(hasCheckoutContactErrors(errors), true);
    assert.equal(errors.name, 'Name is required');
    assert.equal(errors.phone, 'Phone number is required');
  });

  it('maps generic backend Required errors to field-specific messages', () => {
    const missing = normalizeCheckoutSubmissionError('Required', {
      deliveryType: 'pickup',
      enteredName: 'Bilal Ahmed',
      enteredPhone: '',
      profileName: '',
      profilePhone: '',
    });
    assert.equal(missing.errors.phone, 'Phone number is required');
    assert.equal(missing.errors.name, undefined);
    assert.match(missing.message, /Phone number is required/);
    assert.doesNotMatch(missing.message, /^Required$/);

    const bothMissing = normalizeCheckoutSubmissionError('Required', {
      deliveryType: 'pickup',
      enteredName: '',
      enteredPhone: '',
      profileName: '',
      profilePhone: '',
    });
    assert.equal(bothMissing.errors.name, 'Name is required');
    assert.equal(bothMissing.errors.phone, 'Phone number is required');
    assert.doesNotMatch(bothMissing.message, /^Required$/);
  });

  it('does not surface bare Required even when local contact appears valid', () => {
    const normalized = normalizeCheckoutSubmissionError('Required', baseInput);
    assert.notEqual(normalized.message.trim(), 'Required');
    assert.match(normalized.message, /required order details are missing/i);
  });

  it('keeps both contact fields available after login when profile data is partial', () => {
    const ui = buildCheckoutContactUiState({
      deliveryType: 'express',
      enteredName: '',
      enteredPhone: '',
      addressRecipientName: '',
      addressPhone: '',
      profileName: 'Ayesha Profile',
      profilePhone: '',
    });
    assert.equal(ui.showFields, true);
    assert.equal(ui.showNameField, true);
    assert.equal(ui.showPhoneField, true);
    assert.equal(ui.namePlaceholder, 'Ayesha Profile');
    assert.equal(ui.phonePlaceholder, 'Phone number');
    assert.equal(ui.effective.name, 'Ayesha Profile');
    assert.equal(ui.effective.phone, '');

    const errors = validateCheckoutContact(ui.effective, 'express');
    assert.equal(errors.name, undefined);
    assert.equal(errors.phone, 'Phone number is required');
  });

  it('keeps entered contact values intact when a failed submission is normalized', () => {
    const input: CheckoutContactInput = {
      deliveryType: 'pickup',
      enteredName: 'Bilal Ahmed',
      enteredPhone: '03001234567',
      profileName: '',
      profilePhone: '',
    };
    const normalized = normalizeCheckoutSubmissionError('Invalid input: expected string, received undefined', input);
    assert.deepEqual(normalized.errors, {});
    assert.match(normalized.message, /required order details are missing/i);

    const afterFailure = buildCheckoutContactUiState(input);
    assert.equal(afterFailure.nameValue, 'Bilal Ahmed');
    assert.equal(afterFailure.phoneValue, '03001234567');
  });

  it('preserves non-contact backend errors', () => {
    const normalized = normalizeCheckoutSubmissionError('Store is currently closed', {
      deliveryType: 'pickup',
      enteredName: '',
      enteredPhone: '',
    });
    assert.equal(normalized.message, 'Store is currently closed');
    assert.deepEqual(normalized.errors, {});
  });

  it('preserves field-specific backend validation messages', () => {
    const state = normalizeCheckoutSubmissionError('Complete the state / province field', baseInput);
    assert.equal(state.message, 'Complete the state / province field');
    assert.deepEqual(state.errors, {});

    const pickup = normalizeCheckoutSubmissionError('Complete the phone number field', {
      deliveryType: 'pickup',
      enteredName: 'Bilal Ahmed',
      enteredPhone: '03001234567',
      profileName: '',
      profilePhone: '',
    });
    assert.equal(pickup.message, 'Complete the phone number field');
    assert.deepEqual(pickup.errors, {});
  });
});
