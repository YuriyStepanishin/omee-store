import test from 'node:test';
import assert from 'node:assert/strict';
import { altegioConfig, checkAltegioConnection } from '../src/services/altegio.js';
import { checkSale, sendSale } from '../src/services/altegioSales.js';

const env = {
  ALTEGIO_PARTNER_TOKEN: 'fixture-partner', ALTEGIO_USER_TOKEN: 'fixture-old',
  ALTEGIO_LOCATION_ID: '123', ALTEGIO_STORAGE_ID: '456',
};
const cfg = id => altegioConfig({ ...env, ALTEGIO_CLIENT_ID: id, ALTEGIO_CLIENT_SECRET: 'fixture-secret' });
const api = data => Response.json({ success: true, data });
const token = n => Response.json({ access_token: 'fixture-token-' + n, expires_in: 3600 });
const endpoint = 'https://api.alteg.io/oauth/token';

test('an incomplete OAuth setup does not silently fall back; legacy still works when no OAuth configured', () => {
  assert.equal(altegioConfig({...env, ALTEGIO_CLIENT_ID: 'partial'}), null);
  assert.equal(altegioConfig(env).userToken, 'fixture-old');
  assert.equal(cfg('test-credentials').userToken, undefined);
});

test('OAuth shares one token across catalog, storage and sales reads, using only V1', async () => {
  let tokenRequests = 0;
  const request = async (url, opts) => {
    if (url === endpoint) {
      assert.deepEqual(Object.fromEntries(opts.body), {grant_type:'client_credentials',location_id:'123',resource:'https://api.alteg.io'});
      assert.equal(opts.headers.Authorization, 'Basic ' + Buffer.from('test-shared:fixture-secret').toString('base64'));
      return token(++tokenRequests);
    }
    assert.equal(opts.headers.Authorization, 'Bearer fixture-token-1');
    assert.match(url, /\/api\/v1\//);
    if (url.endsWith('/products/789')) return api({good_id:789,title:'Sample',actual_amounts:[
      {storage_id:12,amount:40},{storage_id:456,amount:0}
    ]});
    if (url.includes('/products?page=1')) return api([{good_id:789,title:'Sample'}]);
    if (url.includes('/products?page=2')) return api([]);
    if (url.endsWith('/storages/123')) return api([{id:456,title:'Test warehouse'}]);
    if (url.includes('/storages/transactions/123?')) return api([]);
    throw new Error('Unexpected URL');
  };
  const config = cfg('test-shared');
  const [result, sale] = await Promise.all([
    checkAltegioConnection(config, '789', request),
    checkSale(config, {date:'2026-12-18 09:00:00',document:{comment:'fixture'},goods_transactions:[]}, request),
  ]);
  assert.equal(result.productCount,1);
  assert.equal(result.product.stock,0);
  assert.equal(sale,null);
  assert.equal(tokenRequests,1);
});

test('renews after a rejected read, but never repeats a rejected sale POST', async () => {
  const config = cfg('test-renew');
  let requests = 0, reads = 0, posts = 0;
  const request = async (url, opts) => {
    if (url === endpoint) return token(++requests);
    if (opts.method === 'POST') {
      ++posts;
      return Response.json({}, {status:401});
    }
    if (++reads === 1) return Response.json({}, {status:401});
    assert.equal(opts.headers.Authorization, 'Bearer fixture-token-2');
    return api({good_id:789,actual_amounts:[{storage_id:456,amount:4}]});
  };
  assert.equal((await checkAltegioConnection(config,'789',request,true)).product.stock,4);
  await assert.rejects(sendSale(config,{},request), /HTTP 401/);
  assert.deepEqual([requests,reads,posts],[2,2,1]);
});

test('keeps an absent warehouse balance unknown and rejects ambiguous balances', async () => {
  const config = cfg('test-stock');
  let amounts = [];
  const request = async url => url === endpoint ? token(1) : api({good_id:789,actual_amounts:amounts});
  assert.equal((await checkAltegioConnection(config,'789',request,true)).product.stock,null);
  amounts = [{storage_id:456,amount:4},{storage_id:456,amount:5}];
  await assert.rejects(checkAltegioConnection(config,'789',request,true), /некоректний залишок/);
});

test('OAuth errors redact private upstream responses and do not use the old token', async () => {
  const config = cfg('test-denied');
  let count = 0;
  const request = async url => {
    assert.equal(url, endpoint);
    ++count;
    return Response.json({error_description:'fixture secret'}, {status:403});
  };
  await assert.rejects(checkAltegioConnection(config,'789',request,true), error =>
    error.status === 502 && !error.message.includes('fixture'));
  assert.equal(count,1);
});
