import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney } from '../src/utils/formatMoney.ts';

test('money has a stable Ukrainian display with fixed currency label', () => {
  assert.equal(formatMoney(1210), '1\u00a0210,00\u00a0грн');
  assert.equal(formatMoney('986.5'), '986,50\u00a0грн');
  assert.equal(formatMoney(0), '0,00\u00a0грн');
  assert.equal(formatMoney(-1234567.89), '-1\u00a0234\u00a0567,89\u00a0грн');
  assert.equal(formatMoney(12.345), '12,35\u00a0грн');
  assert.equal(formatMoney(1.005), '1,01\u00a0грн');
});
