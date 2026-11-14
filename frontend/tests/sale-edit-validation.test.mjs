import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSaleEditForm } from '../src/lib/sale-edit-validation.ts';

const itemId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function validForm(overrides = {}) {
  return {
    studentNumber: '0012',
    barcode: '',
    fullName: 'Student',
    notes: '',
    packingCharge: '0',
    packingChargeEnabled: true,
    lines: [{ itemId, quantity: 1, unitPrice: '12.34' }],
    activeItemIds: new Set([itemId]),
    ...overrides,
  };
}

test('sale edit form accepts valid student, item, and packing-charge values', () => {
  assert.equal(validateSaleEditForm(validForm()), null);
});

test('sale edit form rejects empty and invalid lines instead of dropping them', () => {
  assert.match(validateSaleEditForm(validForm({ lines: [] })), /at least one item/);
  assert.match(
    validateSaleEditForm(validForm({
      lines: [
        { itemId, quantity: 1, unitPrice: '10.00' },
        { itemId: '', quantity: 1, unitPrice: '10.00' },
      ],
    })),
    /line 2/,
  );
  assert.match(
    validateSaleEditForm(validForm({
      lines: [{ itemId, quantity: 1.5, unitPrice: '10.00' }],
    })),
    /positive whole number/,
  );
  assert.match(
    validateSaleEditForm(validForm({
      lines: [{ itemId, quantity: 1, unitPrice: '10.001' }],
    })),
    /Unit price/,
  );
});

test('sale edit form validates student strings and company packing-charge policy', () => {
  assert.match(validateSaleEditForm(validForm({ studentNumber: '  ' })), /Student number/);
  assert.match(validateSaleEditForm(validForm({ barcode: 'x'.repeat(101) })), /Barcode/);
  assert.match(validateSaleEditForm(validForm({ fullName: 'x'.repeat(201) })), /Full name/);
  assert.match(
    validateSaleEditForm(validForm({ packingCharge: '1.001' })),
    /Packing charge/,
  );
  assert.match(
    validateSaleEditForm(validForm({ packingCharge: '100000.01' })),
    /Packing charge/,
  );
  assert.match(
    validateSaleEditForm(validForm({ packingCharge: '1', packingChargeEnabled: false })),
    /disabled/,
  );
});
