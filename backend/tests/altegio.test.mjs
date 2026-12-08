import assert from 'node:assert/strict';
import { test } from 'node:test';
import { altegioConfig, checkAltegioConnection } from '../src/services/altegio.js';

const env = {
  ALTEGIO_LOCATION_ID: '42',
  ALTEGIO_PARTNER_TOKEN: 'partner-test',
  ALTEGIO_USER_TOKEN: 'user-test',
};
const products = [{ id: '100', attributes: { title: 'Шампунь' } }];
const warehouses = [{ id: 10, title: 'Магазин' }, { id: 20, title: 'Студія' }];
const balance = (storageId, quantity) => ({
  type: 'good_storage_amount',
  attributes: { good_id: 100, storage_id: storageId, sale_amount: quantity, consumable_amount: 250 },
});

function altegioResponse({ storages = warehouses, amounts = [] } = {}) {
  return async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer partner-test, User user-test');
    assert.equal(options.redirect, 'error');
    if (url === 'https://api.alteg.io/api/v2/locations/42/products?page=1&limit=250')
      return Response.json({ data: products });
    if (url === 'https://api.alteg.io/api/v2/locations/42/products?page=2&limit=250')
      return Response.json({ data: [{ id: '101', attributes: { title: 'Маска' } }] });
    if (url === 'https://api.alteg.io/api/v2/locations/42/products?page=3&limit=250')
      return Response.json({ data: [] });
    if (url === 'https://api.alteg.io/api/v1/storages/42')
      return Response.json({ success: true, data: storages });
    assert.equal(url, 'https://api.alteg.io/api/v2/locations/42/products/100/storage_amounts');
    return Response.json({ data: amounts });
  };
}

test('Altegio reports sale units for the configured warehouse, including zero', async () => {
  const config = altegioConfig({ ...env, ALTEGIO_STORAGE_ID: '20' });
  const result = await checkAltegioConnection(config, '100', altegioResponse({
    amounts: [balance(10, 5), balance(20, 0)],
  }));
  assert.equal(result.warehouse.id, '20');
  assert.equal(result.productCount, 2);
  assert.deepEqual(result.products[1], { id: '101', title: 'Маска' });
  assert.deepEqual(result.product, { id: '100', title: 'Шампунь', stock: 0 });
});

test('Altegio resolves a sole warehouse and keeps missing stock distinct from zero', async () => {
  const result = await checkAltegioConnection(altegioConfig(env), '100', altegioResponse({
    storages: [warehouses[0]],
  }));
  assert.equal(result.warehouse.id, '10');
  assert.equal(result.product.stock, null);
});

test('Altegio permits access checks when warehouse selection is ambiguous', async () => {
  const config = altegioConfig(env);
  const result = await checkAltegioConnection(config, null, altegioResponse());
  assert.equal(result.warehouse, null);
  assert.equal(result.warehouses.length, 2);
  await assert.rejects(checkAltegioConnection(config, '100', altegioResponse()), { status: 409 });
});

test('Altegio reports credential errors without including upstream details', async () => {
  assert.equal(altegioConfig({ ...env, ALTEGIO_STORAGE_ID: '0' }), null);
  await assert.rejects(checkAltegioConnection(null), { status: 503 });
  await assert.rejects(checkAltegioConnection(altegioConfig(env), null, async () =>
    Response.json({ message: 'upstream information' }, { status: 403 })
  ), error => error.status === 502 && !error.message.includes('upstream'));
});

test('single variant sync only reads its warehouse balance when the warehouse is configured', async () => {
  const config = altegioConfig({ ...env, ALTEGIO_STORAGE_ID: '20' });
  const urls = [];
  const result = await checkAltegioConnection(config, '100', async url => {
    urls.push(url);
    return Response.json({ data: [balance(20, 4)] });
  }, true);
  assert.deepEqual(urls, ['https://api.alteg.io/api/v2/locations/42/products/100/storage_amounts']);
  assert.equal(result.product.stock, 4);
});
