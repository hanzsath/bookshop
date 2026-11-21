import test from 'node:test';
import assert from 'node:assert/strict';
import { CreateSaleWithStudentSchema } from '../src/modules/sales/routes.js';

const sale = {
  companyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  student: { mode: 'existing', studentId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
  items: [{ itemId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', quantity: 1 }],
};

test('sale quantities remain positive integers and may exceed available stock', () => {
  assert.equal(CreateSaleWithStudentSchema.safeParse({
    ...sale, items: [{ ...sale.items[0], quantity: 100 }],
  }).success, true);
  assert.equal(CreateSaleWithStudentSchema.safeParse({
    ...sale, items: [{ ...sale.items[0], quantity: 0 }],
  }).success, false);
  assert.equal(CreateSaleWithStudentSchema.safeParse({
    ...sale, items: [{ ...sale.items[0], quantity: -1 }],
  }).success, false);
});

test('sale requests no longer support an override permission or reason', () => {
  const result = CreateSaleWithStudentSchema.parse({
    ...sale, overrideStock: true, overrideReason: 'no longer required',
  });
  assert.equal('overrideStock' in result, false);
  assert.equal('overrideReason' in result, false);
});
