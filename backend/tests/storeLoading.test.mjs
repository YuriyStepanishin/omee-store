import test from 'node:test';
import assert from 'node:assert/strict';
import {getPool,closePool,secureConnectionString} from '../src/config/db.js';
import {storeController} from '../src/controllers/store.js';

test('store info does not fetch products; catalog starts independent reads together',async()=>{
 const url='postgres://localhost/store-loading-test';
 const pool=getPool(url);const calls=[];let release;
 const gate=new Promise(resolve=>{release=resolve;});
 pool.query=async sql=>{calls.push(sql);await gate;return {rows:[]};};
 const controller=storeController({mode:'postgres',databaseUrl:url});
 let result;
 const pending=controller.catalog({}, {json(value){result=value;}});
 assert.equal(calls.length,6);
 release();await pending;
 assert.deepEqual(result.products,[]);assert.equal(result.preview,undefined);
 calls.length=0;
 await controller.info({}, {json(value){result=value;}});
 assert.equal(calls.length,1);assert.match(calls[0],/site_settings/);
 assert.equal(result.products,undefined);
 await closePool();
});

test('banners and journal load independently from the product catalog', async () => {
 const url = 'postgres://localhost/store-sections-test';
 const pool = getPool(url);
 const calls = [];
 const banner = { id: 'banner-1', title: 'Банер' };
 const media = { id: 'media-1', title: 'Відео' };
 pool.query = async sql => {
  calls.push(sql);
  if (sql.includes('FROM banners')) return { rows: [banner] };
  if (sql.includes('FROM site_media')) return { rows: [media] };
  return { rows: [] };
 };
 const controller = storeController({ mode: 'postgres', databaseUrl: url });
 let result;
 const response = { json(value) { result = value; } };
 try {
  await controller.banners({}, response);
  assert.deepEqual(result, { banners: [banner] });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /FROM banners/);
  calls.length = 0;
  await controller.journal({}, response);
  assert.deepEqual(result, { media: [media], blog: [] });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(sql => !/FROM (products|banners)/.test(sql)));
 } finally {
  await closePool();
 }
});

test('SSL aliases preserve full certificate checks without changing explicit libpq settings',()=>{
 const url='postgres://user:password@localhost/store?sslmode=require';
 assert.equal(new URL(secureConnectionString(url)).searchParams.get('sslmode'),'verify-full');
 assert.equal(new URL(secureConnectionString(url+'&uselibpqcompat=true')).searchParams.get('sslmode'),'require');
 assert.equal(new URL(secureConnectionString(url.replace('require','disable'))).searchParams.get('sslmode'),'disable');
});
