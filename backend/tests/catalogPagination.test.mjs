import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCartProducts,loadCatalogPage,loadCatalogFacets,orderDemoCatalog} from '../src/models/catalog.js';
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
 assert.match(calls[1].sql,/DESC,md5\(p.id::text \|\| \$7::text\),p.id/);assert.doesNotMatch(calls[1].sql,/DROP TABLE/);
});
test('facets deduplicate brands and categories',async()=>{
 const pool={async query(){return {rows:[{category:'Шампуні',brand:'A'},{category:'Шампуні',brand:'B'},{category:'Маски',brand:'A'}]};}};
 assert.deepEqual(await loadCatalogFacets(pool),{categories:['Маски','Шампуні'],brands:['A','B'],categoriesByLine:{hair:[],body:[],other:[]}});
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

test('random default uses one bounded bound seed across pages; explicit newest does not shuffle',async()=>{
 const calls=[];const pool={async query(sql,values){calls.push({sql,values});return {rows:sql.startsWith('SELECT count')?[{total:100}]:[]};}};
 for (const page of [1,2])await loadCatalogPage(pool,{page,seed:'1f2d3c4b5a698877'});
 for (const call of [calls[1],calls[3]])assert.ok(call.sql.replace(/\s+/g,' ').includes('ORDER BY (EXISTS (SELECT 1 FROM product_variants stock_variant WHERE stock_variant.product_id=p.id AND stock_variant.is_active AND stock_variant.stock > 0 AND stock_variant.price > 0)) DESC'));
 for (const call of [calls[1],calls[3]])assert.match(call.sql,/DESC,md5\(p.id::text \|\| \$7::text\),p.id LIMIT \$5 OFFSET \$6/);
 assert.deepEqual(calls[1].values.slice(4),[24,0,'1f2d3c4b5a698877']);
 assert.deepEqual(calls[3].values.slice(4),[24,24,'1f2d3c4b5a698877']);
 await loadCatalogPage(pool,{seed:"'; DROP TABLE --"});
 assert.equal(calls[5].values[6],'0000000000000000');
 await loadCatalogPage(pool,{sort:'newest',seed:'1f2d3c4b5a698877'});
 assert.match(calls[7].sql,/ORDER BY p.created_at DESC,p.id/);
 assert.equal(calls[7].values.length,6);
});

test('demo pagination is repeatable for the same visit and shuffles with another seed',()=>{
 const products=Array.from({length:48},(_,i)=>({id:String(i)}));
 const a=orderDemoCatalog(products,undefined,'0011223344556677').map(p=>p.id);
 const b=orderDemoCatalog(products,'random','0011223344556677').map(p=>p.id);
 const c=orderDemoCatalog(products,'random','1122334455667788').map(p=>p.id);
 assert.deepEqual(a,b);
 assert.notDeepEqual(a,c);
 assert.equal(new Set([...a.slice(0,24),...b.slice(24,48)]).size,48);
});

test('catalog shuffle ranks all purchasable items ahead of zero stock or inactive packages',()=>{
 const products=[{id:'zero',price:100,stock:0},{id:'standalone',price:100,stock:1},
  {id:'variants',price:100,stock:0,variants:[{isActive:true,price:100,stock:1}]},
  {id:'inactive',price:100,stock:9,variants:[{isActive:false,price:100,stock:9}]}];
 const ids=orderDemoCatalog(products,'random','0011223344556677').map(p=>p.id);
 assert.deepEqual(new Set(ids.slice(0,2)),new Set(['standalone','variants']));
 assert.deepEqual(new Set(ids.slice(2)),new Set(['zero','inactive']));
});
