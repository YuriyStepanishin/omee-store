import { altegioConfig } from './altegio.js';
import { buildSale, checkSale, sendSale, salesConfig } from './altegioSales.js';

export async function readSalesConfig(pool, env = process.env) {
  if (!altegioConfig(env)) return null;
  const {rows} = await pool.query("SELECT value FROM site_settings WHERE key='altegio_sales_automation'");
  const value = rows[0]?.value;
  if (value?.enabled !== true) return null;
  return salesConfig({...env, ALTEGIO_SALES_ENABLED:'true',
    ALTEGIO_STORAGE_ID:String(value.storageId ?? ''), ALTEGIO_SALES_TEAM_MEMBER_ID:String(value.teamMemberId ?? '')});
}
export async function processAltegioSale(pool, orderId, {env = process.env, request = fetch} = {}) {
  const config = await readSalesConfig(pool,env);
  if (!config) return 'disabled';
  // Commit the claim before external I/O. An uncertain request is never retried automatically.
  const {rowCount} = await pool.query("UPDATE altegio_sales_queue SET state='sending',updated_at=now() WHERE order_id=$1 AND state='queued'",[orderId]);
  if (!rowCount) return 'already_claimed';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const order = (await client.query('SELECT o.id,o.status,o.total,o.payment_method AS "paymentMethod", ' +
      'o.payment_status AS "paymentStatus",t.state AS "paymentState", ' +
      "to_char(t.updated_at AT TIME ZONE 'Europe/Kyiv','YYYY-MM-DD HH24:MI:SS') AS \"localPaidAt\" " +
      'FROM orders o JOIN liqpay_transactions t ON t.order_id=o.id WHERE o.id=$1 FOR UPDATE OF t,o',[orderId])).rows[0];
    let state, documentId = null, reason = null;
    if (!order || order.status==='CANCELED' || order.paymentStatus!=='PAID' || order.paymentState!=='success') {
      state = 'skipped'; reason = 'not_paid_or_canceled';
    } else {
      const lines = (await client.query('SELECT i.quantity,i.price, CASE WHEN COUNT(v.id) = 1 THEN MAX(v.altegio_product_id)::text END AS "crmId" ' +
        'FROM order_items i LEFT JOIN product_variants v ON v.source_product_id=i.product_id WHERE i.order_id=$1 GROUP BY i.product_id,i.quantity,i.price',
        [orderId])).rows;
      try {
        const sale = buildSale(config,{...order,lines});
        const window = AbortSignal.timeout(13000);
        const bounded = (url,options) => request(url,{...options,signal:AbortSignal.any([window,options.signal])});
        const existing = await checkSale(config,sale,bounded);
        documentId = (existing ?? await sendSale(config,sale,bounded)).documentId;
        state = 'done';
      } catch (error) {
        state = 'review';
        reason = ['config','payment','mapping','total','invalid','review','upstream'].includes(error?.code)
          ? error.code : 'unconfirmed';
      }
    }
    await client.query("UPDATE altegio_sales_queue SET state=$2,document_id=$3,reason=$4,updated_at=now() WHERE order_id=$1 AND state='sending'",
      [orderId,state,documentId,reason]);
    await client.query('COMMIT');
    return state;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }
}
