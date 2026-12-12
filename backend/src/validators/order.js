import {validateDelivery} from './delivery.js';
import {randomUUID} from 'node:crypto';
import {catalog} from '../../catalog.mjs';
export function paymentComment(payment, online = false) {
  const allowed = ['on_confirmation','bank_transfer'];
  if (online) allowed.push('liqpay');
  if (payment.deliveryCarrier === 'nova_poshta') allowed.push('on_receipt');
  if (!allowed.includes(payment.method) || (payment.callback !== undefined && typeof payment.callback !== 'boolean'))
    throw Object.assign(new Error('Перевірте спосіб оплати та підтвердження замовлення.'), {status:400});
  return payment.callback === undefined ? '' : payment.callback ? 'Передзвоніть мені' : 'Можна без дзвінка';
}
export function validateOrder(body) {
  if (!body || !Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw new Error('Додайте товари до кошика.');
  const seen = new Set();
  const items = body.items.map(item => {
    const product = catalog.products.find(p => p.id === item?.productId);
    if (!product || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99 || seen.has(item.productId)) throw new Error('Некоректний товар або кількість (від 1 до 99).');
    seen.add(item.productId);
    return { productId:product.id, sku:product.sku, title:product.title, qty:item.qty, unitPrice:product.price, lineTotal:product.price*item.qty };
  });
  const customer = {};
  for (const key of ['fullName','phone','email','city','address']) {
    const value = body.payment?.[key];
    if (typeof value !== 'string' || !value.trim() || value.length > (key==='address'?300:120)) throw new Error('Заповніть контактні дані й адресу доставки.');
    customer[key] = value.trim();
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new Error('Вкажіть коректний email.');
  if (!/^\+?[\d\s()\-]{10,25}$/.test(customer.phone) || customer.phone.replace(/\D/g,'').length < 10) throw new Error('Вкажіть коректний телефон.');
  const comment = paymentComment(body.payment);
  const delivery=validateDelivery(body.payment);
  return { delivery, comment, paymentMethod: body.payment.method, orderId:randomUUID(), createdAt:new Date().toISOString(), status:'NEW', customer, items, amount:Math.round(items.reduce((sum,i)=>sum+i.lineTotal,0)*100)/100, currency:'UAH' };
}
