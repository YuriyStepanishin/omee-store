import test from 'node:test';
import assert from 'node:assert/strict';
import {saveOffer, getOffer, defaultTerms} from '../src/services/offer.js';
import {createOrder} from '../src/models/orders.js';

const draft={legalName:'Тестова компанія',taxId:'12345678',address:'Тестова адреса',email:'test@example.com',phone:'0501234567',terms:defaultTerms};
test('only complete, explicitly published terms are public and previous versions remain unchanged',async()=>{
  const settings=new Map();
  const pool={async query(sql,[key,value]){
    if(sql.startsWith('SELECT')) return {rows:[{value:settings.get(key)}]};
    for(const name of key)settings.set(name,JSON.parse(value));
  }};
  await saveOffer(pool,{...draft,legalName:'',publish:false});
  assert.equal(await getOffer(pool),null);
  await assert.rejects(saveOffer(pool,{...draft,legalName:' ',publish:true}),{status:400});
  await assert.rejects(saveOffer(pool,{...draft,taxId:'123',publish:true}),{status:400});
  const first=await saveOffer(pool,{...draft,iban:'secret',publish:true});
  assert.equal((await getOffer(pool)).iban,undefined);
  await saveOffer(pool,{...draft,terms:'Зміни'});
  assert.deepEqual(await getOffer(pool),first);
  const second=await saveOffer(pool,{...draft,terms:'Нові умови',publish:true});
  assert.notEqual(first.version,second.version);
  assert.deepEqual(await getOffer(pool,'offer_version_'+first.version),first);
  assert.deepEqual(await getOffer(pool),second);
});
test('order rejects missing and outdated consent and records the accepted version',async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const payload={items:[{productId:id,qty:1}],payment:{fullName:'Тест Покупець',phone:'+380961234567',email:'test@example.com',city:'Хмельницький',address:'Відділення 1',method:'on_confirmation',deliveryCarrier:'nova_poshta',deliveryType:'branch'}};
 let comment;
 const client={release(){},async query(sql,args){
   if(sql.includes('offer_current'))return {rows:[{version:'current'}]};
   if(sql.includes('JOIN product_variants v'))return {rows:[{id,price:12,stock:1,is_active:true,variant_active:true,variant_id:id}]};
   if(sql.startsWith('INSERT INTO orders'))comment=args.at(-1);
   return {rows:[]};
 }};
 const pool={connect:async()=>client};
 for(const acceptedOffer of [null,true,'old',undefined])await assert.rejects(createOrder(pool,{...payload,acceptedOffer}),{status:409});
 assert.equal(comment,undefined);
 await createOrder(pool,{...payload,acceptedOffer:'current'});
 assert.match(comment,/Прийнято оферту current/);
});
