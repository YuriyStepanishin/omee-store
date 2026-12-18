import { altegioAuthorization, invalidateAltegioAuthorization } from './altegioAuth.js';
import { altegioConfig, altegioId } from './altegio.js';

const fail = (message, code) => Object.assign(new Error(message), { code });
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cents = value => {
  if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(String(value))) return NaN;
  return Math.round(Number(value) * 100);
};
export function saleComment(id) {
  if (!uuid.test(id)) throw fail('Невірний номер замовлення.', 'invalid');
  return 'OMEE ' + id.toLowerCase();
}
export function salesConfig(env = process.env) {
  if (env.ALTEGIO_SALES_ENABLED !== 'true') return null;
  const config = altegioConfig(env);
  const teamMemberId = altegioId(env.ALTEGIO_SALES_TEAM_MEMBER_ID?.trim());
  if (!config?.storageId || !teamMemberId)
    throw fail('Для продажів Altegio потрібні точний склад і відповідальний співробітник.', 'config');
  return { ...config, teamMemberId };
}
export function buildSale(config, order) {
  if (!altegioId(config.locationId) || !altegioId(config.storageId) || !altegioId(config.teamMemberId))
    throw fail('Не налаштовано склад або відповідального Altegio.', 'config');
  if (order.paymentMethod !== 'liqpay' || order.paymentStatus !== 'PAID' ||
      order.paymentState !== 'success' || order.status === 'CANCELED')
    throw fail('Замовлення не має підтвердженої оплати LiqPay або скасоване.', 'payment');
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(order.localPaidAt))
    throw fail('Невірна дата підтвердження оплати.', 'invalid');
  const goods = order.lines.map(line => {
    const id = altegioId(line.crmId);
    const unit = cents(line.price);
    if (!id || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || !Number.isSafeInteger(unit) || unit < 1 ||
        !Number.isSafeInteger(unit * line.quantity))
      throw fail('Щонайменше одне фасування не зіставлене або має невірну кількість чи ціну.', 'mapping');
    return { good_id: Number(id), amount: line.quantity, operation_unit_type: 1, cost_per_unit: unit / 100,
      cost: unit * line.quantity / 100 };
  });
  if (!goods.length || new Set(goods.map(x => x.good_id)).size !== goods.length ||
      goods.reduce((total, item) => total + cents(item.cost), 0) !== cents(order.total))
    throw fail('Товари не збігаються із сумою оплати.', 'total');
  // No paid/account/client: LiqPay already took payment; this is only an inventory sale.
  return { type_id: 1, storage_id: Number(config.storageId), team_member_id: Number(config.teamMemberId),
    date: order.localPaidAt, document: { comment: saleComment(order.id) }, goods_transactions: goods };
}
function linesMatch(values, goods, fromListing) {
  if (!Array.isArray(values) || values.length !== goods.length) return false;
  const seen = new Set();
  return values.every(line => {
    const key = Number(fromListing ? line.good?.id : line.good_id);
    const good = goods.find(item => item.good_id === key);
    const matches = good && !seen.has(key) && Number(line.amount) === (fromListing ? -good.amount : good.amount) &&
      cents(line.cost) === cents(good.cost);
    seen.add(key);
    return matches;
  });
}
async function api(config, path, request, payload, retry = true) {
  const auth = await altegioAuthorization(config, request);
  const response = await request('https://api.alteg.io/api/v1' + path, {
    method: payload ? 'POST' : 'GET', headers: { Accept:'application/vnd.api.v2+json',
      Authorization: auth, 'Content-Type':'application/json' },
    redirect:'error', signal:AbortSignal.timeout(7000), ...(payload && {body:JSON.stringify(payload)}),
  });
  if (response.status === 401 && config.clientId && config.clientSecret) {
    invalidateAltegioAuthorization(config, auth);
    // Never retry a write here; the queue verifies the warehouse document before retrying.
    if (!payload && retry) return api(config, path, request, undefined, false);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success !== true) throw fail('Altegio не підтвердив операцію (HTTP ' + response.status + ').', 'upstream');
  return body.data;
}
export async function checkSale(config, sale, request = fetch) {
  const day = sale.date.slice(0, 10);
  const seen = new Map();
  for (let page = 1; page <= 20; page++) {
    const values = await api(config, '/storages/transactions/' + config.locationId + '?page=' + page +
      '&count=100&start_date=' + day + '&end_date=' + day, request);
    if (!Array.isArray(values) || values.some(x => !altegioId(x?.id)))
      throw fail('Altegio не повернув список рухів складу.', 'upstream');
    const added = values.filter(x => !seen.has(Number(x.id)));
    added.forEach(x => seen.set(Number(x.id), x));
    if (values.length && !added.length) throw fail('Не вдалося перевірити всі сторінки продажів Altegio.', 'upstream');
    if (values.length >= 100) continue;
    const tx = [...seen.values()];
    const marked = tx.filter(x => x.comment === sale.document.comment);
    if (marked.length) {
      const documentId = altegioId(marked[0].document_id);
      if (!documentId || !marked.every(x => altegioId(x.document_id) === documentId && Number(x.type_id) === 1 &&
          Number(x.storage?.id) === sale.storage_id) || !linesMatch(marked,sale.goods_transactions,true))
        throw fail('У Altegio є документ з цим номером OMEE, але товарні рядки не збігаються.', 'review');
      return { documentId };
    }
    const possible = tx.some(x => Number(x.type_id) === 1 && Number(x.storage?.id) === sale.storage_id &&
      !(/^OMEE [0-9a-f-]{36}$/i.test(String(x.comment))) &&
      sale.goods_transactions.some(y => y.good_id === Number(x.good?.id) && -y.amount === Number(x.amount) &&
        cents(x.cost) === cents(y.cost)));
    if (possible) throw fail('Є схожий продаж без номера OMEE. Потрібна звірка перед списанням.', 'review');
    return null;
  }
  throw fail('Перевірка дублів Altegio не охопила весь день.', 'upstream');
}
export async function sendSale(config, sale, request = fetch) {
  const data = await api(config,'/storage_operations/operation/' + config.locationId,request,sale);
  const documentId = altegioId(data?.document_id);
  if (!documentId || Number(data.type_id) !== 1 || Number(data.storage_id) !== sale.storage_id ||
      data.document?.comment !== sale.document.comment || data.paid !== false || Number(data.account_id) !== 0 ||
      !linesMatch(data.goods_transactions,sale.goods_transactions,false))
    throw fail('Отримано неповне підтвердження Altegio. Не повторюйте продаж без звірки.', 'review');
  return { documentId };
}
