import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCartProducts,loadCatalogPage,loadCatalogFacets} from '../src/models/catalog.js';
test('catalog pagination bounds inputs and parameterizes filters',async()=>{
 const calls=[];const pool={async query(sql,values){calls.push({sql,values});return {rows:calls.length===1?[{total:2}]:[]};}};
 const result=await loadCatalogPage(pool,{page:2.8,limit:999,search:'маска',brand:'Brand',category:'Маски',line:'hair',sort:'price_asc'});
 assert.deepEqual(result,{products:[],page:2,limit:48,total:2,pages:1});
 assert.deepEqual(calls[0].values,['маска','Brand','Маски','hair']);
 assert.deepEqual(calls[1].values,['маска','Brand','Маски','hair',48,48]);
 for (const {sql} of calls) {
  assert.match(sql, /EXISTS\s*\(\s*SELECT 1 FROM product_variants v\s+WHERE v\.product_id=p\.id AND v\.is_active AND v\.sku ILIKE '%'\|\|\$1\|\|'%'\s*\)/);
 }
 assert.match(calls[1].sql,/LIMIT 1/);assert.match(calls[1].sql,/ORDER BY p.price ASC,p.id/);
});
test('invalid sorting cannot inject SQL',async()=>{
 const calls=[];const pool={async query(sql,values){calls.push({sql,values});return {rows:calls.length===1?[{total:0}]:[]};}};
 await loadCatalogPage(pool,{search:'x'.repeat(200),sort:'DROP TABLE products',line:'invalid'});
 assert.equal(calls[0].values[0].length,120);assert.equal(calls[0].values[3],'');
 assert.match(calls[1].sql,/ORDER BY p.created_at DESC,p.id/);assert.doesNotMatch(calls[1].sql,/DROP TABLE/);
});
test('facets deduplicate brands and categories',async()=>{
 const pool={async query(){return {rows:[{category:'Шампуні',brand:'A'},{category:'Шампуні',brand:'B'},{category:'Маски',brand:'A'}]};}};
 assert.deepEqual(await loadCatalogFacets(pool),{categories:['Маски','Шампуні'],brands:['A','B']});
});

test('cart lookup binds a single UUID array and handles variants and standalone products', async () => {
 const sourceId = '11111111-1111-4111-8111-111111111111';
 const parentId = '22222222-2222-4222-8222-222222222222';
 const standaloneId = '33333333-3333-4333-8333-333333333333';

 for (const ids of [[sourceId], [sourceId, standaloneId, sourceId], [standaloneId]]) {
  const sourceIds = [...new Set(ids)];
  const variants = ids.includes(sourceId) ? [{product_id:parentId}] : [];
  const expectedProducts = [
   ...(ids.includes(sourceId) ? [parentId] : []),
   ...(ids.includes(standaloneId) ? [standaloneId] : []),
  ];
  const calls = [];
  const pool = {async query(sql, values) {
   calls.push({sql, values});
   return {rows:calls.length === 1 ? variants : expectedProducts.map(id => ({id, images:[]}))};
  }};

  const products = await loadCartProducts(pool, ids);
  assert.match(calls[0].sql, /source_product_id=ANY\(\$1::uuid\[\]\)/);
  assert.deepEqual(calls[0].values, [sourceIds]);
  assert.deepEqual(calls[1].values, [null, [...sourceIds, ...variants.map(row => row.product_id)]]);
  assert.deepEqual(products.map(product => product.id), expectedProducts);
 }

 assert.deepEqual(await loadCartProducts({query() { throw new Error('Unexpected query'); }}, []), []);
});
