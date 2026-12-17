import {novaApi} from './novaShipment.js';

const invalid = (message,status) => Object.assign(new Error(message),{status});
const cacheMs = 60_000;

export function createNovaTracking({api=novaApi(), now=Date.now}={}) {
  const cache = new Map();
  const pending = new Map();
  async function track(order) {
    const tt = String(order.tracking_number ?? '').trim();
    if (!/^nova_poshta:/.test(order.delivery_method ?? '') || !/^\d{14}$/.test(tt))
      throw invalid('Немає коректного номера ТТН Нової пошти.',404);
    const digits=String(order.customer_phone ?? '').replace(/\D/g,'');
    const phone=digits.length===10?'38'+digits:digits;
    if(!/^380\d{9}$/.test(phone))
      throw invalid('Неможливо перевірити статус: перевірте телефон отримувача.',409);
    const key=tt+':'+phone;
    const hit=cache.get(key);
    if(hit && now()-hit.time<cacheMs) return hit.value;
    if(pending.has(key)) return pending.get(key);
    const request=(async()=>{
      const rows=await api('TrackingDocument','getStatusDocuments',{Documents:[{DocumentNumber:tt,Phone:phone}]});
      const row=rows.find(item=>String(item?.Number ?? item?.DocumentNumber ?? '')===tt);
      const code=String(row?.StatusCode ?? '');
      const status=typeof row?.Status==='string'?row.Status.trim().slice(0,400):'';
      if(!/^\d{1,4}$/.test(code)||!status)
        throw invalid('Нова пошта не повернула статус цього відправлення.',502);
      const time=now();
      const value={status,checkedAt:new Date(time).toISOString()};
      cache.delete(key);
      if(cache.size>=200)cache.delete(cache.keys().next().value);
      cache.set(key,{time,value});
      return value;
    })().finally(()=>pending.delete(key));
    pending.set(key,request);
    return request;
  }
  return track;
}

export const readNovaTracking=createNovaTracking();

export async function trackingForOrder(pool,id,{userId,track=readNovaTracking}={}) {
  const {rows:[order]}=await pool.query(
    'SELECT delivery_method,tracking_number,customer_phone FROM orders WHERE id=$1'+(userId?' AND user_id=$2':''),
    userId?[id,userId]:[id]
  );
  if(!order)throw invalid('Замовлення не знайдено.',404);
  return track(order);
}
