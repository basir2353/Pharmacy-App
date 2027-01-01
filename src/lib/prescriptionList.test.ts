import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addUploadedPrescription,
  uploadPrescriptionActionLabel,
} from './prescriptionList';

type TestPrescription = { number: string; status: string; storeId: string };

describe('multiple prescription uploads', () => {
  it('adds a new prescription without replacing or deleting previous records', () => {
    const existing: TestPrescription[] = [
      { number: 'PX-2201', status: 'approved', storeId: 'store-a' },
      { number: 'PX-2202', status: 'pending', storeId: 'store-b' },
    ];
    const created: TestPrescription = {
      number: 'PX-2203',
      status: 'pending',
      storeId: 'store-b',
    };

    const next = addUploadedPrescription(existing, created);

    assert.deepEqual(
      next.map((item) => item.number),
      ['PX-2203', 'PX-2201', 'PX-2202'],
    );
    assert.equal(next.length, 3);
    assert.deepEqual(next.slice(1), existing);
    assert.equal(next[1].status, 'approved');
    assert.equal(next[1].storeId, 'store-a');
    assert.equal(next[2].storeId, 'store-b');
    // The original list is not mutated.
    assert.deepEqual(
      existing.map((item) => item.number),
      ['PX-2201', 'PX-2202'],
    );
  });

  it('accumulates multiple successive uploads while preserving every earlier record', () => {
    const first: TestPrescription = {
      number: 'PX-2201',
      status: 'pending',
      storeId: 'store-a',
    };
    const second: TestPrescription = {
      number: 'PX-2202',
      status: 'pending',
      storeId: 'store-b',
    };
    const third: TestPrescription = {
      number: 'PX-2203',
      status: 'pending',
      storeId: 'store-a',
    };

    let list = addUploadedPrescription([] as TestPrescription[], first);
    list = addUploadedPrescription(list, second);
    list = addUploadedPrescription(list, third);

    assert.deepEqual(
      list.map((item) => item.number),
      ['PX-2203', 'PX-2202', 'PX-2201'],
    );
    assert.deepEqual(list[1], second);
    assert.deepEqual(list[2], first);
  });

  it('does not duplicate a record if the same prescription number is returned again', () => {
    const existing: TestPrescription[] = [
      { number: 'PX-2202', status: 'pending', storeId: 'store-b' },
      { number: 'PX-2201', status: 'approved', storeId: 'store-a' },
    ];
    const created: TestPrescription = {
      number: 'PX-2202',
      status: 'pending',
      storeId: 'store-b',
    };

    const next = addUploadedPrescription(existing, created);

    assert.deepEqual(
      next.map((item) => item.number),
      ['PX-2202', 'PX-2201'],
    );
  });

  it('keeps the upload another prescription action available after successes', () => {
    assert.equal(uploadPrescriptionActionLabel(0), 'Upload Prescription');
    assert.equal(uploadPrescriptionActionLabel(1), 'Upload Another Prescription');
    assert.equal(uploadPrescriptionActionLabel(5), 'Upload Another Prescription');
  });
});
