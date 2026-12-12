import {z} from 'zod';

const fail=(message,status=409)=>Object.assign(new Error(message),{status});
const uuid=z.string().uuid();
const dimension=z.number().int().min(1).max(120);
export const parcel=z.object({
  city:uuid, point:uuid, weight:z.number().positive().max(30),
  length:dimension,width:dimension,height:dimension,
  payer:z.enum(['Recipient','Sender']),version:z.string().min(1).max(80),
}).strict();
const name=z.string().trim().min(1).max(60).regex(/^[\p{L}’ʼ' -]+$/u);
export const shipment=parcel.extend({
  sender:uuid,contact:uuid,first:name,last:name,middle:name.optional(),
  confirm:z.literal(true),codAmount:z.number().positive().optional(),price:z.number().positive(),
});

export function novaApi(key=process.env.NOVA_POSHTA_API_KEY,fetcher=fetch){
  return async(modelName,calledMethod,methodProperties)=>{
    if(!key?.trim()) throw fail('Не налаштовано ключ Нової пошти.',503);
    const response=await fetcher('https://api.novaposhta.ua/v2.0/json/',{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
      body:JSON.stringify({apiKey:key.trim(),modelName,calledMethod,methodProperties})
    }).catch(()=>null);
    if(!response?.ok)throw fail('Немає відповіді Нової пошти.',503);
    const data=await response.json().catch(()=>null);
    if(!data?.success || !Array.isArray(data.data)){
      const codes=Array.isArray(data?.errorCodes)?data.errorCodes.filter(c=>/^\d+$/.test(c)).join(', '):'';
      throw fail('Нова пошта не підтвердила запит. Перевірте дані.'+(codes?' Код '+codes:''),502);
    }
    return data.data;
  };
}

export async function senders(api){
  const rows=await api('Counterparty','getCounterparties',{CounterpartyProperty:'Sender',Page:'1'});
  const result=[];
  for(const row of rows){
    const contacts=await api('Counterparty','getCounterpartyContactPersons',{Ref:row.Ref,Page:'1'});
    for(const c of contacts){
      result.push({sender:row.Ref,contact:c.Ref,name:row.Description,person:c.Description,phone:c.Phones});
    }
  }
  return result;
}

function phone(value){
  const digits=String(value??'').replace(/\D/g,'');
  const number=digits.length===10?'38'+digits:digits;
  if(!/^380\d{9}$/.test(number))throw fail('Перевірте український номер телефону відправника та отримувача.');
  return number;
}
export function properties(order,input){
  if(!['nova_poshta:branch','nova_poshta:locker'].includes(order.delivery_method) ||
     !order.delivery_city_ref || !order.delivery_point_ref)
    throw fail('Потрібні місто та пункт отримання з довідника Нової пошти.');
  if(order.tracking_number || order.np_state || !['NEW','PROCESSING','PACKED','PAID'].includes(order.status) ||
     input.version!==order.version)throw fail('Замовлення змінилось або ТТН уже оформлюється. Оновіть картку.');
  const {length,width,height,weight}=input;
  return {CitySender:input.city,CityRecipient:order.delivery_city_ref,Weight:String(weight),
    VolumeGeneral:String(length*width*height/1000000),SeatsAmount:'1',
    Cost:String(Math.ceil(Number(order.total))),CargoType:'Parcel',ServiceType:'WarehouseWarehouse',
    PayerType:input.payer,PaymentMethod:'Cash',
    OptionsSeat:[{volumetricLength:String(length),volumetricWidth:String(width),
      volumetricHeight:String(height),weight:String(weight)}]};
}

export async function processShipment(pool,directory,id,input,api=novaApi()){
  const order=(await pool.query(`SELECT id,delivery_method,delivery_city_ref,delivery_point_ref,
    payment_method,payment_status,tracking_number,total,status,customer_phone,updated_at::text AS version,
    to_jsonb(orders) ? 'np_state' AS ready,
    to_jsonb(orders)->>'np_state' AS np_state FROM orders WHERE id=$1`,[id])).rows[0];
  if(!order)throw fail('Замовлення не знайдено.',404);
  const params=properties(order,input);
  if(input.confirm && !order.ready)throw fail('Для створення ТТН потрібна міграція 018.');
  await directory.checkWarehouse(input.city,input.point,false);
  await directory.checkWarehouse(params.CityRecipient,order.delivery_point_ref,order.delivery_method==='nova_poshta:locker');
  const [quote]=await api('InternetDocument','getDocumentPrice',params);
  const price=Number(quote?.Cost);
  if(!Number.isFinite(price)||price<=0)throw fail('Не вдалося визначити тариф.',502);
  const cod=order.payment_method==='on_receipt' && order.payment_status==='UNCONFIRMED';
  const codAmount=cod ? Number(order.total) : undefined;
  if(cod && (!Number.isFinite(codAmount)||codAmount<=0))throw fail('Перевірте суму післяплати.');
  if(!input.confirm)return {price,declared:Number(params.Cost),...(cod && {codAmount})};
  if(input.codAmount!==codAmount)throw fail('Сума післяплати змінилася. Повторіть розрахунок.');
  if(cod && !['PROCESSING','PACKED'].includes(order.status))throw fail('Спочатку підтвердьте замовлення в адмінці.');
  if(!cod && order.payment_status!=='PAID')throw fail('Створення ТТН доступне для оплачених замовлень без післяплати.');
  if(price!==input.price)throw fail('Тариф змінився. Повторіть розрахунок.');
  const sender=(await senders(api)).find(s=>s.sender===input.sender && s.contact===input.contact);
  if(!sender)throw fail('Повторно виберіть відправника.');
  const SendersPhone=phone(sender.phone),RecipientsPhone=phone(order.customer_phone);
  // Commit the claim before contacting the carrier. A timeout must not cause a second shipment.
  const claim=await pool.query(`UPDATE orders SET np_state='pending',updated_at=now()
    WHERE id=$1 AND updated_at::text=$2 AND np_state IS NULL AND tracking_number IS NULL
    AND payment_method=$3 AND payment_status=$4 AND total=$5 AND status=$6`,
    [id,input.version,order.payment_method,order.payment_status,order.total,order.status]);
  if(!claim.rowCount)throw fail('Замовлення змінилось або запит уже надіслано.');
  let sent=false;
  try{
    const [recipient]=await api('Counterparty','save',{CounterpartyProperty:'Recipient',
      CounterpartyType:'PrivatePerson',FirstName:input.first,LastName:input.last,
      MiddleName:input.middle||'',Phone:RecipientsPhone,CityRef:params.CityRecipient});
    const contact=recipient?.ContactPerson?.data?.[0]?.Ref;
    if(!recipient?.Ref||!contact)throw fail('Перевірте ПІБ та телефон отримувача.');
    const date=new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());
    sent=true;
    const [doc]=await api('InternetDocument','save',{...params,DateTime:date,Description:'Косметика',
      ...(cod && {BackwardDeliveryData:[{PayerType:'Recipient',CargoType:'Money',RedeliveryString:codAmount.toFixed(2)}]}),
      InfoRegClientBarcodes:id,Sender:sender.sender,ContactSender:sender.contact,SenderAddress:input.point,
      SendersPhone,Recipient:recipient.Ref,ContactRecipient:contact,RecipientAddress:order.delivery_point_ref,RecipientsPhone});
    if(!/^\d{14}$/.test(String(doc?.IntDocNumber))||!uuid.safeParse(doc?.Ref).success)throw fail('Немає номера ТТН.');
    const saved=await pool.query(`UPDATE orders SET np_state='issued',np_document_ref=$2,
      tracking_number=$3,np_cost=$4,updated_at=now() WHERE id=$1 AND np_state='pending'`,
      [id,doc.Ref,String(doc.IntDocNumber),Number(doc.CostOnSite)>0?Number(doc.CostOnSite):price]);
    if(!saved.rowCount)throw fail('Не збережено номер.');
    return {tracking:String(doc.IntDocNumber)};
  }catch(error){
    if(sent)throw fail('Результат створення ТТН невідомий. Перевірте кабінет Нової пошти. Повторне створення заблоковано.',502);
    await pool.query("UPDATE orders SET np_state=NULL WHERE id=$1 AND np_state='pending'",[id]);
    throw error;
  }
}
