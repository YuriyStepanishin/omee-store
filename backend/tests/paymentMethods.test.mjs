import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentComment } from '../src/validators/order.js';

test('manual bank transfer is not accepted for new orders', () => {
  for (const online of [false, true]) {
    for (const deliveryCarrier of ['nova_poshta', 'meest', 'pickup']) {
      assert.throws(() => paymentComment({ method: 'bank_transfer', deliveryCarrier }, online), { status: 400 });
    }
  }
});

test('online payment and Nova Poshta cash on delivery remain available', () => {
  assert.equal(paymentComment({ method: 'liqpay', deliveryCarrier: 'pickup' }, true), '');
  assert.throws(() => paymentComment({ method: 'liqpay', deliveryCarrier: 'pickup' }), { status: 400 });
  assert.equal(paymentComment({ method: 'on_receipt', deliveryCarrier: 'nova_poshta' }), '');
  assert.throws(() => paymentComment({ method: 'on_receipt', deliveryCarrier: 'meest' }), { status: 400 });
  assert.equal(paymentComment({ method: 'on_confirmation', deliveryCarrier: 'meest' }), '');
});
