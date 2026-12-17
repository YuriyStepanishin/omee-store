import test from 'node:test';
import assert from 'node:assert/strict';
import {createNovaTracking, trackingForOrder} from '../src/services/novaTracking.js';

const number='20450000123456';
const order={delivery_method:'nova_poshta:branch',tracking_number:number,customer_phone:'067 000 00 00'};
test('Nova Poshta tracking returns only public status, coalesces requests and refreshes after the cache window',async()=>{
 let calls=0,time=0;
 const track=createNovaTracking({now:()=>time,async api(model,method,args){
  calls++;
  assert.equal(model,'TrackingDocument');
  assert.equal(method,'getStatusDocuments');
  assert.deepEqual(args,{Documents:[{DocumentNumber:number,Phone:'380670000000'}]});
  return [{Number:number,StatusCode:'7',Status:'Прибуло у відділення',Phone:'should not be returned',RecipientFullName:'private'}];
 }});
 const values=await Promise.all([track(order),track(order)]);
 assert.deepEqual(values,[{status:'Прибуло у відділення',checkedAt:'1970-01-01T00:00:00.000Z'},{status:'Прибуло у відділення',checkedAt:'1970-01-01T00:00:00.000Z'}]);
 assert.equal(calls,1);
 time=61000;await track(order);assert.equal(calls,2);
});
test('tracking does not call provider for invalid or other-carrier orders and rejects a different tracking number',async()=>{
 let calls=0;
 const track=createNovaTracking({async api(){calls++;return [{Number:'20450000123457',Status:'В дорозі',StatusCode:'5'}];}});
 await assert.rejects(()=>track({...order,delivery_method:'meest:branch'}),{status:404});
 await assert.rejects(()=>track({...order,customer_phone:null}),{status:409});
 await assert.rejects(()=>track({...order,tracking_number:'bad'}),{status:404});
 assert.equal(calls,0);
 await assert.rejects(()=>track(order),{status:502});
 assert.equal(calls,1);
});
test('customer tracking checks ownership in SQL before contacting the carrier',async()=>{
 let checked=false;
 const db={async query(sql,args){
  assert.match(sql,/WHERE id=\$1 AND user_id=\$2$/);
  assert.deepEqual(args,['order-id','buyer-id']);return {rows:[]};
 }};
 await assert.rejects(()=>trackingForOrder(db,'order-id',{userId:'buyer-id',track:()=>{checked=true;}}),{status:404});
 assert.equal(checked,false);
});
