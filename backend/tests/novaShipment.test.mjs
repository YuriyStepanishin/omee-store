import test from 'node:test';
import assert from 'node:assert/strict';
import {parcel, shipment, processShipment} from '../src/services/novaShipment.js';

const ref='db5c88ac-391c-11dd-90d9-001a92567626';
const box=parcel.parse({city:ref,point:ref,weight:1,length:20,width:10,height:10,
  version:'1',payer:'Recipient'});
const issue=shipment.parse({...box,confirm:true,price:70,sender:ref,contact:ref,
  first:'Тест',last:'Приклад'});

function setup(overrides={},timeout=false){
  const order={status:'NEW',version:'1',ready:true,payment_status:'PAID',total:'499.50',
    delivery_method:'nova_poshta:locker',delivery_city_ref:ref,delivery_point_ref:ref,
    customer_phone:'0500000000',...overrides};
  const calls=[],checks=[];
  const pool={async query(sql,args){
    if(sql.startsWith('SELECT'))return {rows:[order]};
    if(sql.includes("SET np_state='pending'"))order.np_state='pending';
    else if(sql.includes("SET np_state='issued'")){
      order.np_state='issued';
      order.tracking_number=args[2];
    }else order.np_state=null;
    return {rowCount:1};
  }};
  const directory={checkWarehouse:async(c,p,locker)=>checks.push(locker)};
  async function api(model,method,data){
    calls.push([method,data]);
    if(method==='getDocumentPrice')return [{Cost:70}];
    if(method==='getCounterparties')return [{Ref:ref}];
    if(method==='getCounterpartyContactPersons')return [{Ref:ref,Phones:'380500000000'}];
    assert.equal(order.np_state,'pending');
    if(model==='Counterparty')return [{Ref:ref,ContactPerson:{data:[{Ref:ref}]}}];
    if(timeout)throw Error('timeout');
    return [{Ref:ref,IntDocNumber:'20450000000000'}];
  }
  return {run:input=>processShipment(pool,directory,ref,input,api),calls,checks,order};
}

test('quote works before migration, validates both offices and cannot issue',async()=>{
  const {run,calls,checks}=setup({ready:false});
  assert.deepEqual(await run(box),{price:70,declared:500});
  assert.deepEqual(checks,[false,true]);
  assert.equal(calls.length,1);
  assert.equal(calls[0][1].VolumeGeneral,'0.002');
  assert.equal(parcel.safeParse(issue).success,false);
  await assert.rejects(run(issue),/018/);
});

test('no carrier writes on invalid destination, unpaid order, stale version or tariff',async()=>{
  for(const changes of [{delivery_point_ref:null},{payment_status:'UNPAID'},{version:'2'},{tracking_number:'123'},{}]){
    const {run,calls}=setup(changes);
    await assert.rejects(run({...issue,price:Object.keys(changes).length?70:71}));
    assert.ok(!calls.some(([method])=>method==='save'));
  }
});

test('confirmed shipment saves tracking once',async()=>{
  const {run,order}=setup();
  assert.deepEqual(await run(issue),{tracking:'20450000000000'});
  assert.equal(order.tracking_number,'20450000000000');
  assert.equal(order.np_state,'issued');
  await assert.rejects(run(issue));
});

test('COD uses the exact unpaid total, not declared value or shipping fee',async()=>{
  const cod={payment_method:'on_receipt',payment_status:'UNCONFIRMED',status:'PROCESSING'};
  const {run,calls}=setup(cod);
  assert.deepEqual(await run(box),{price:70,declared:500,codAmount:499.5});
  await assert.rejects(run(issue),/Сума/);
  await assert.rejects(run({...issue,codAmount:500}),/Сума/);
  await assert.rejects(setup({...cod,status:'NEW'}).run({...issue,codAmount:499.5}),/підтвердьте/);
  await run({...issue,payer:'Sender',codAmount:499.5});
  assert.deepEqual(calls.at(-1)[1].BackwardDeliveryData,
    [{PayerType:'Recipient',CargoType:'Money',RedeliveryString:'499.50'}]);
});

test('paid receipt orders cannot collect a second time',async()=>{
  const {run,calls}=setup({payment_method:'on_receipt'});
  await assert.rejects(run({...issue,codAmount:499.5}),/Сума/);
  await run(issue);
  assert.equal(calls.at(-1)[1].BackwardDeliveryData,undefined);
});

test('lost response prevents duplicate shipment',async()=>{
  const {run,order,calls}=setup({},true);
  await assert.rejects(run(issue),/заблоковано/);
  assert.equal(order.np_state,'pending');
  await assert.rejects(run(issue));
  assert.equal(calls.filter(([m])=>m==='save').length,2);
});
