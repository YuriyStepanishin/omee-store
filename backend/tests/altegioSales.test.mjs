import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSale,checkSale,sendSale,salesConfig} from '../src/services/altegioSales.js';
import {processAltegioSale} from '../src/services/altegioSalesQueue.js';
const env={ALTEGIO_PARTNER_TOKEN:'p',ALTEGIO_USER_TOKEN:'u',ALTEGIO_LOCATION_ID:'1',ALTEGIO_STORAGE_ID:'2',ALTEGIO_SALES_TEAM_MEMBER_ID:'3',ALTEGIO_SALES_ENABLED:'true'};
const config=salesConfig(env);
const order={id:'11111111-1111-4111-8111-111111111111',status:'NEW',paymentMethod:'liqpay',paymentStatus:'PAID',paymentState:'success',localPaidAt:'2026-12-17 19:45:00',total:'1220.00',lines:[{crmId:'4',quantity:1,price:'1220.00'}]};
const sale=buildSale(config,order);
const response=data=>new Response(JSON.stringify({success:true,data}),{status:200});
const listing={id:77,document_id:55,type_id:1,comment:sale.document.comment,good:{id:4},storage:{id:2},cost:1220,amount:-1};
const confirmed={document_id:55,type_id:1,storage_id:2,paid:false,account_id:0,document:sale.document,goods_transactions:sale.goods_transactions};
test('mapped and confirmed sale sends inventory only, no money or contacts',async()=>{
 assert.equal(salesConfig({...env,ALTEGIO_SALES_ENABLED:'false'}),null);
 assert.throws(()=>buildSale(config,{...order,paymentStatus:'UNCONFIRMED'}),{code:'payment'});
 assert.throws(()=>buildSale(config,{...order,lines:[{...order.lines[0],crmId:null}]}),{code:'mapping'});
 assert.throws(()=>buildSale(config,{...order,total:500}),{code:'total'});
 assert.deepEqual(await sendSale(config,sale,async(url,options)=>{
   assert.match(url,/\/storage_operations\/operation\/1$/);
   assert.equal(options.method,'POST');
   assert.deepEqual(JSON.parse(options.body),sale);
   assert.ok(!('paid' in sale) && !('client' in sale) && !('account_id' in sale));
   return response(confirmed);
 }),{documentId:'55'});
});
test('document marker prevents duplicates and a similar unmarked sale goes to review',async()=>{
 assert.deepEqual(await checkSale(config,sale,async()=>response([listing])),{documentId:'55'});
 await assert.rejects(()=>checkSale(config,sale,async()=>response([{...listing,comment:''}])),{code:'review'});
 await assert.rejects(()=>sendSale(config,sale,async()=>response({...confirmed,paid:true})),{code:'review'});
});
function mockDb(){
 let state='queued', saved=null;
 const client={async query(sql,vals){
  if(sql.startsWith('SELECT o.id'))return {rows:[order]};
  if(sql.startsWith('SELECT i.quantity'))return {rows:order.lines};
  if(sql.includes('SET state=$2')){state=vals[1];saved=vals.slice(1);}
  return {rows:[]};
 },release(){}};
 return {async query(sql){
  if(sql.startsWith('SELECT value'))return {rows:[{value:{enabled:true,storageId:'2',teamMemberId:'3'}}]};
  if(state!=='queued')return {rowCount:0};
  state='sending'; return {rowCount:1};
 },connect:async()=>client,get saved(){return saved;}};
}
test('concurrent callbacks result in only one POST; uncertain responses are not repeated',async()=>{
 for(const uncertain of [false,true]){
  const db=mockDb();let posts=0;
  const request=async(url,options)=>{
   if(options.method==='GET')return response([]);
   posts++;
   if(uncertain) throw Error('connection lost after request');
   return response(confirmed);
  };
  const run=()=>processAltegioSale(db,order.id,{env,request});
  assert.deepEqual((await Promise.all([run(),run()])).sort(),['already_claimed',uncertain?'review':'done'].sort());
  assert.equal(await run(),'already_claimed');
  assert.equal(posts,1);
  assert.equal(db.saved[1],uncertain?null:'55');
 }
});
