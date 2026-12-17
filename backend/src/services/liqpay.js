import {createCipheriv,createDecipheriv,createHash,randomBytes,timingSafeEqual} from 'node:crypto';

export const problem = (message,status=400) => Object.assign(new Error(message),{status});
export function masterKey() {
  const value=process.env.LIQPAY_ENCRYPTION_KEY || '';
  if(!/^[a-f0-9]{64}$/i.test(value)) throw problem('На сервері потрібно встановити LIQPAY_ENCRYPTION_KEY.',503);
  return Buffer.from(value,'hex');
}
export function siteOrigin() {
  const url = process.env.LIQPAY_SITE_ORIGIN?.replace(/\/$/,'');
  if(!url || !/^https:\/\/[a-z0-9.-]+$/i.test(url)) throw problem('Вкажіть HTTPS-адресу магазину у LIQPAY_SITE_ORIGIN.',503);
  return url;
}
export function seal(key,publicKey) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',masterKey(),iv);
  cipher.setAAD(Buffer.from(publicKey));
  const body=Buffer.concat([cipher.update(key,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64');
}
export function unseal(row) {
  const raw=Buffer.from(row.secret,'base64');
  const decipher=createDecipheriv('aes-256-gcm',masterKey(),raw.subarray(0,12));
  decipher.setAAD(Buffer.from(row.public_key));
  decipher.setAuthTag(raw.subarray(12,28));
  return Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]).toString('utf8');
}
function sign(data,key) {
  return createHash('sha3-256').update(key).update(data).update(key).digest('base64');
}
export function paymentMethods(value) {
  if (value === undefined) return undefined; // Existing merchants inherit LiqPay Checkout defaults.
  const allowed = ['card', 'gpay', 'apay'];
  if (!Array.isArray(value) || !value.length || value.some(code => !allowed.includes(code)))
    throw problem('Виберіть хоча б один доступний спосіб оплати.');
  return allowed.filter(code => value.includes(code));
}
export function sandboxCheckout(publicKey,privateKey,id,methods) {
  const valid=k=>typeof k==='string' && /^sandbox_[a-zA-Z0-9_-]{4,248}$/.test(k);
  if(!valid(publicKey)||!valid(privateKey)||publicKey===privateKey)
    throw problem('Потрібні два різні тестові ключі LiqPay з префіксом sandbox_.');
  return signedForm({public_key:publicKey,methods},id,100,privateKey);
}
export function checkout(row,id,cents) {
  return signedForm(row,id,cents,unseal(row));
}
function signedForm(row,id,cents,key) {
  const test=row.public_key.startsWith('sandbox_');
  const origin=test ? null : siteOrigin();
  const data=Buffer.from(JSON.stringify({
    version:7, public_key:row.public_key, action:'pay', amount:cents/100, currency:'UAH',
    paytypes:paymentMethods(row.methods)?.join(','),
    order_id:id, description:'OMEE Store · '+id, language:'uk',
    ...(origin && {server_url:origin+'/api/liqpay/callback',result_url:origin+'/payment?return=1'})
  })).toString('base64');
  return {data,signature:sign(data,key)};
}
export async function preparePayment(client,id,cents) {
  const row=(await client.query('SELECT * FROM liqpay_settings WHERE current_config AND enabled FOR SHARE')).rows[0];
  if(!row || row.public_key.startsWith('sandbox_')) throw problem('Онлайн-оплата недоступна. Оберіть оплату після підтвердження.',409);
  const settings = await client.query("SELECT value FROM site_settings WHERE key='liqpay_methods'");
  const form=checkout({...row,methods:settings.rows[0]?.value},id,cents);
  await client.query('INSERT INTO liqpay_transactions(order_id,config_id) VALUES($1,$2)',[id,row.id]);
  return form;
}
export async function callback(pool,data,signature) {
  const invalid=()=>problem('Невірне повідомлення LiqPay.');
  if(typeof data!=='string'||typeof signature!=='string'||signature.length!==44) throw invalid();
  let event;
  try {event=JSON.parse(Buffer.from(data,'base64').toString('utf8'));} catch {throw invalid();}
  if(typeof event?.order_id!=='string'||!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(event?.order_id)) throw invalid();
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const row=(await client.query(`SELECT s.public_key,s.secret,t.state,t.payment_id,o.total
      FROM liqpay_transactions t JOIN liqpay_settings s ON s.id=t.config_id
      JOIN orders o ON o.id=t.order_id WHERE t.order_id=$1 AND o.payment_method='liqpay'
      FOR UPDATE OF t,o`,[event.order_id])).rows[0];
    if(!row || row.public_key.startsWith('sandbox_') || !/^[A-Za-z0-9+/]{43}=$/.test(signature) ||
       !timingSafeEqual(Buffer.from(sign(data,unseal(row))),Buffer.from(signature)) ||
       event.public_key!==row.public_key || event.currency!=='UAH' || event.action!=='pay' ||
       !['string','number'].includes(typeof event.amount) || !/^\d+(\.\d{1,2})?$/.test(String(event.amount)) || Number(event.amount)!==Number(row.total)) throw invalid();
    if(['success','reversed','failure','error'].includes(event.status) &&
       row.state!=='reversed' && (row.state!=='success'||event.status==='reversed')) {
      const paid=event.status==='success';
      const reversed=event.status==='reversed';
      const pid=paid||reversed ? String(event.payment_id ?? '') : null;
      if(pid!==null && (!/^\d+$/.test(pid)|| (row.payment_id && row.payment_id!==pid))) throw invalid();
      await client.query('UPDATE liqpay_transactions SET state=$2,payment_id=$3,updated_at=now() WHERE order_id=$1',[event.order_id,event.status,pid]);
      if(paid||reversed) await client.query('UPDATE orders SET payment_status=$2,updated_at=now() WHERE id=$1',[event.order_id,paid?'PAID':'UNCONFIRMED']);
    }
    if (event.status === 'success' && row.state !== 'reversed' &&
        (await client.query("SELECT to_regclass('public.altegio_sales_queue') AS queue")).rows[0]?.queue) {
      await client.query("INSERT INTO altegio_sales_queue(order_id) VALUES ($1) ON CONFLICT DO NOTHING",[event.order_id]);
    }
    await client.query('COMMIT');
    return event.status === 'success' ? event.order_id : null;
  } catch(error) {await client.query('ROLLBACK');throw error;} finally {client.release();}
}
