import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {callback,checkout,seal,unseal,preparePayment} from '../src/services/liqpay.js';

process.env.LIQPAY_ENCRYPTION_KEY=randomBytes(32).toString('hex');
process.env.LIQPAY_SITE_ORIGIN='https://shop.example';
const key=randomBytes(32).toString('hex');
const publicKey='i000000001';
const id=randomUUID();
const row={public_key:publicKey,secret:seal(key,publicKey),total:'101.25',state:'pending'};
const signature=data=>createHash('sha3-256').update(key+data+key).digest('base64');
test('LiqPay encrypts the private key and signs the server amount',()=>{
  assert.equal(unseal(row),key);
  assert.throws(()=>unseal({...row,public_key:'changed'}));
  const form=checkout(row,id,10125);
  const payload=JSON.parse(Buffer.from(form.data,'base64'));
  assert.equal(payload.amount,101.25);
  assert.equal(payload.server_url,'https://shop.example/api/liqpay/callback');
  assert.equal(form.signature,signature(form.data));
  assert.ok(!JSON.stringify(payload).includes(key));
});
test('sandbox and missing settings cannot create live transactions',async()=>{
  for(const rows of [[],[{public_key:'sandbox_demo'}]]){
    await assert.rejects(preparePayment({query:async()=>({rows})},id,100),{status:409});
  }
});
function fixture(){
  const stored={...row};
  const changes=[];
  const client={release(){},async query(sql,args){
    if(sql.startsWith('SELECT')) return {rows:[stored]};
    if(sql.startsWith('UPDATE liqpay_transactions')) [stored.state,stored.payment_id]=args.slice(1);
    if(sql.startsWith('UPDATE orders')) changes.push(args[1]);
  }};
  async function send(extra={},invalid=false){
    const event={order_id:id,public_key:publicKey,action:'pay',currency:'UAH',amount:101.25,status:'success',payment_id:123,...extra};
    const data=Buffer.from(JSON.stringify(event)).toString('base64');
    return callback({connect:async()=>client},data,invalid?signature('invalid'):signature(data));
  }
  return {send,changes};
}
test('invalid callbacks cannot mark an order paid',async()=>{
  const {send,changes}=fixture();
  await assert.rejects(send({},true),{status:400});
  for(const fields of [{amount:1},{currency:'USD'},{public_key:'other'},{action:'hold'},{payment_id:null}]){
    await assert.rejects(send(fields),{status:400});
  }
  await send({status:'sandbox'});
  await send({status:'failure'});
  assert.deepEqual(changes,[]);
});
test('duplicate and out-of-order callbacks do not repeat or undo settlement',async()=>{
  const {send,changes}=fixture();
  await send();await send();await send({status:'failure'});
  assert.deepEqual(changes,['PAID']);
  await send({status:'reversed'});await send();
  assert.deepEqual(changes,['PAID','UNCONFIRMED']);
});

test('temporary sandbox form cannot use production keys or link to an order',async()=>{
  const {sandboxCheckout}=await import('../src/services/liqpay.js');
  assert.throws(()=>sandboxCheckout(publicKey,key,'test-only'));
  const form=sandboxCheckout('sandbox_public','sandbox_private','test-only');
  const data=JSON.parse(Buffer.from(form.data,'base64'));
  assert.equal(data.amount,1);
  assert.equal(data.currency,'UAH');
  assert.equal(data.server_url,undefined);
  assert.equal(data.public_key,'sandbox_public');
});

test('wallet choices are signed and limited to supported LiqPay methods',async()=>{
  const {sandboxCheckout}=await import('../src/services/liqpay.js');
  for (const methods of [[],['wallet'],['card','bad'],null,'gpay']) {
    assert.throws(()=>checkout({...row,methods},id,100),{status:400});
  }
  const form=sandboxCheckout('sandbox_public','sandbox_private','test-only',['gpay','apay']);
  assert.equal(JSON.parse(Buffer.from(form.data,'base64')).paytypes,'gpay,apay');
  const client={query:async sql=>{
    if(sql.includes('FROM liqpay_settings'))return {rows:[row]};
    if(sql.includes('FROM site_settings'))return {rows:[{value:['apay','gpay','card']}]};
    assert.match(sql,/INSERT INTO liqpay_transactions/);
  }};
  const live=await preparePayment(client,id,10125);
  assert.equal(JSON.parse(Buffer.from(live.data,'base64')).paytypes,'card,gpay,apay');
  assert.equal(live.signature,signature(live.data));
  assert.equal(JSON.parse(Buffer.from(checkout(row,id,100).data,'base64')).paytypes,undefined);
});

test('merchant drafts, IBAN checksum and identifiers',async()=>{
  const {merchantProfile}=await import('../src/services/merchant.js');
  const draft={entity:'fop',iban:'ua21 322313 0000026007233566001',taxId:'0123456789',mcc:'1234',kved:'47.91'};
  const result=merchantProfile({...draft,privateKey:'never-store',enabled:true});
  assert.equal(result.iban,'UA213223130000026007233566001');
  assert.equal(result.privateKey,undefined);
  assert.equal(result.enabled,undefined);
  assert.equal(merchantProfile({entity:'company',taxId:'01234567'}).legalName,'');
  for(const fields of [{taxId:'123'},{entity:'company'},{mcc:'123'},{iban:result.iban.slice(0,-1)+'2'},
    {site:'http://example.com'},{email:'foo'},{kved:'12'}]){
    assert.throws(()=>merchantProfile({...draft,...fields}),{status:400});
  }
});
