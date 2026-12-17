import {Router,urlencoded} from 'express';
import {randomUUID} from 'node:crypto';
import {getPool} from '../config/db.js';
import {processAltegioSale} from '../services/altegioSalesQueue.js';
import {requireRole} from '../middleware/auth.js';
import {defaultTerms,getOffer,saveOffer} from '../services/offer.js';
import {paymentMethods,callback,checkout,masterKey,problem,seal,siteOrigin,unseal,sandboxCheckout} from '../services/liqpay.js';

export function liqpayRoutes(config) {
  const router=Router();
  const pool=()=>getPool(config.databaseUrl);
  async function current() {
    return (await pool().query("SELECT *, (SELECT value FROM site_settings WHERE key='liqpay_methods') AS methods FROM liqpay_settings WHERE current_config")).rows[0];
  }
  router.get('/liqpay',async(req,res)=>{
    res.set('Cache-Control','no-store');
    let enabled=false,methods=[];
    try {
      siteOrigin(); masterKey();
      if(config.mode==='postgres'){
        const row=await current();
        if(row?.enabled && !row.public_key.startsWith('sandbox_') && unseal(row)) {
          methods=paymentMethods(row.methods ?? undefined) ?? [];
          enabled=true;
        }
      }
    } catch { /* Checkout after confirmation remains available. */ }
    res.json({enabled,methods});
  });
  router.post('/liqpay/callback',urlencoded({extended:false,limit:'32kb'}),async(req,res)=>{
    if(config.mode!=='postgres')return res.sendStatus(503);
    const paidOrderId = await callback(pool(),req.body?.data,req.body?.signature);
    if (paidOrderId) {
      try {
        const state = await processAltegioSale(pool(),paidOrderId);
        if (state === 'review') console.warn('Altegio sale needs review:',paidOrderId);
      } catch (e) { console.warn('Altegio sale queued or needs review:',e?.code ?? 'unknown'); }
    }
    res.status(200).send('ok');
  });
  const path='/admin/payments';
  router.use(path,requireRole(config,'ADMIN'),(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(config.mode!=='postgres')return res.sendStatus(503);
    if(req.method!=='GET' && (!req.is('application/json') || req.get('sec-fetch-site')==='cross-site'))
      return res.sendStatus(403);
    if(req.method!=='GET' && req.get('origin') && !config.origins.includes(req.get('origin')) &&
       req.get('origin')!==process.env.LIQPAY_SITE_ORIGIN && req.get('origin')!=='https://'+req.get('host') &&
       req.get('origin')!=='http://'+req.get('host')) return res.sendStatus(403);
    next();
  });
  router.get(path+'/offer',async(req,res)=>{
    const [draft,current]=await Promise.all([getOffer(pool(),'offer_draft'),getOffer(pool())]);
    res.json({draft:draft??current??{legalName:'',taxId:'',address:'',email:'omee.store.km@gmail.com',phone:'+380967580206',terms:defaultTerms},current});
  });
  router.put(path+'/offer',async(req,res)=>{
    res.json(await saveOffer(pool(),req.body));
  });
  router.get(path,async(req,res)=>{
    let encryption=false,origin='',database=true,row;
    try {masterKey();encryption=true;} catch {}
    try {origin=siteOrigin();} catch {}
    try {row=await current();} catch(error) {if(error.code!=='42P01')throw error;database=false;}
    if(row && encryption) {try {unseal(row);} catch {encryption=false;}}
    const methods=row?.methods??undefined;
    res.json({database,encryption,origin,methods,publicKey:row?.public_key??'',enabled:!!row?.enabled});
  });
  router.put(path,async(req,res)=>{
    const {publicKey,privateKey,enabled}=req.body ?? {};
    if(typeof enabled!=='boolean')throw problem('Перевірте режим оплати.');
    if(!enabled && !privateKey && req.body.methods===undefined){
      await pool().query('UPDATE liqpay_settings SET enabled=false WHERE current_config');
      return res.sendStatus(204);
    }
    if(enabled && req.get('origin')!==siteOrigin())
      throw problem('Активувати реальні платежі можна лише на сайті магазину.');
    const methods=paymentMethods(req.body.methods);
    const valid=k=>typeof k==='string' && /^[a-z0-9_-]{8,256}$/i.test(k);
    if(!valid(publicKey) || (enabled && publicKey.startsWith('sandbox_')))throw problem('Перевірте публічний ключ та режим.');
    const client=await pool().connect();
    try {
      await client.query('BEGIN');
      await client.query('LOCK TABLE liqpay_settings IN SHARE ROW EXCLUSIVE MODE');
      if(privateKey){
        if(!valid(privateKey)||privateKey===publicKey||privateKey.startsWith('sandbox_')!==publicKey.startsWith('sandbox_'))
          throw problem('Введіть пару ключів одного режиму LiqPay.');
        const secret=seal(privateKey,publicKey);
        await client.query('UPDATE liqpay_settings SET current_config=false,enabled=false WHERE current_config');
        await client.query('INSERT INTO liqpay_settings(id,public_key,secret,enabled) VALUES($1,$2,$3,$4)',[randomUUID(),publicKey,secret,enabled]);
        await client.query('DELETE FROM liqpay_settings s WHERE NOT current_config AND NOT EXISTS (SELECT 1 FROM liqpay_transactions t WHERE t.config_id=s.id)');
      } else {
        const row=(await client.query('SELECT * FROM liqpay_settings WHERE current_config')).rows[0];
        if(!row||row.public_key!==publicKey||!unseal(row))throw problem('Введіть обидва ключі.');
        await client.query('UPDATE liqpay_settings SET enabled=$1 WHERE current_config',[enabled]);
      }
      if(methods) await client.query(`INSERT INTO site_settings(key,value) VALUES('liqpay_methods',$1::jsonb)
        ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`,[JSON.stringify(methods)]);
      await client.query('COMMIT');
      res.sendStatus(204);
    } catch(error){await client.query('ROLLBACK');throw error;} finally {client.release();}
  });
  router.post(path+'/test',async(req,res)=>{
    const methods=paymentMethods(req.body?.methods);
    if(req.body?.privateKey) {
      return res.json(sandboxCheckout(req.body.publicKey,req.body.privateKey,'test-'+randomUUID(),methods));
    }
    const row=await current();
    if(!row?.public_key.startsWith('sandbox_'))throw problem('Для тесту збережіть тестові ключі.');
    res.json(checkout({...row,methods},'test-'+randomUUID(),100));
  });
  return router;
}
