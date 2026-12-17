'use client';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getOrders,
  getOrder,
  updateOrder,
  updateOrderStatus,
  deleteOrder,
  orderTransitions,
  type OrderDetail,
} from '@/services/admin';
import {
  statusLabels, deliveryLabel, orderStatusLabel, trackingPage,
  paymentMethodLabel, paymentMethodLabels, paymentStatusLabels, paymentState,
  type OrderStatus, type PaymentMethod, type PaymentStatus,
} from '@/constants/order';
import css from '../Admin.module.css';
import EditPanel from '../EditPanel';
import NovaTrackingStatus from '@/components/DeliveryFields/NovaTrackingStatus';
import NovaShipment from './NovaShipment';
const money = (n: string | number) =>
  Number(n).toLocaleString('uk-UA', { style: 'currency', currency: 'UAH' });
const deletableStatuses: ReadonlySet<OrderStatus> = new Set(['NEW', 'PROCESSING', 'PACKED', 'CANCELED']);
type OrderView = 'detail' | 'status' | 'delivery' | 'payment' | 'cancel';
const viewTitles = {
  detail: 'Замовлення', status: 'Зміна статусу', delivery: 'Доставка та ТТН',
  payment: 'Оплата', cancel: 'Скасування замовлення',
} satisfies Record<OrderView, string>;
export default function Orders() {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<OrderDetail | null>(null);
  const [status, setStatus] = useState<OrderStatus>('NEW');
  const [view, setView] = useState<OrderView>('detail');
  const [carrierChecked, setCarrierChecked] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('UNCONFIRMED');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [tracking, setTracking] = useState('');
  const [comment, setComment] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['admin', 'orders', page, filter],
    queryFn: () => getOrders(page, filter),
  });
  function fill(order: OrderDetail) {
    setSelected(order);
    setStatus(order.status);
    setPaymentStatus(order.paymentStatus ?? 'UNCONFIRMED');
    setPaymentMethod(Object.hasOwn(paymentMethodLabels, order.paymentMethod) ? order.paymentMethod as PaymentMethod : '');
    setTracking(order.trackingNumber ?? '');
    setComment(order.comment);
    setCity(order.city);
    setAddress(order.address);
  }
  function show(next: OrderView) {
    if (selected) fill(selected);
    setCarrierChecked(false);
    setMessage('');
    setFailed(false);
    setView(next);
  }
  async function open(id: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      fill(await getOrder(id));
    } catch (e) {
      setFailed(true);
      setMessage(
        e instanceof Error ? e.message : 'Не вдалося відкрити замовлення.'
      );
    } finally {
      setBusy(false);
    }
  }
  async function refreshOrders() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
      client.invalidateQueries({ queryKey: ['admin', 'overview'] }),
      client.invalidateQueries({ queryKey: ['admin', 'customers'] }),
      client.invalidateQueries({ queryKey: ['my-orders'] }),
      client.invalidateQueries({ queryKey: ['loyalty'] }),
      client.invalidateQueries({ queryKey: ['admin', 'products'] }),
      client.invalidateQueries({ queryKey: ['catalog'] }),
      client.invalidateQueries({ queryKey: ['cart-products'] }),
    ]);
  }

  const canDelete = selected && deletableStatuses.has(selected.status) &&
    !selected.npState && selected.paymentMethod !== 'liqpay' && selected.paymentStatus === 'UNCONFIRMED' && !selected.trackingNumber;

  async function remove() {
    if (!selected || !canDelete || busy) return;
    const inventoryNotice = selected.status === 'CANCELED' ? '' : ' Товари повернуться в залишки.';
    if (!window.confirm(`Видалити замовлення №${selected.id.slice(0, 8)} з бази даних назавжди?${inventoryNotice}`)) return;
    setBusy(true);
    setFailed(false);
    setMessage('');
    try {
      await deleteOrder(selected.id, selected.updatedAt);
      setSelected(null);
      if (page > 1 && data?.items.length === 1 && data.items[0].id === selected.id) setPage(page - 1);
      await refreshOrders();
      setMessage('Замовлення видалено з Бази Даних.');
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof Error ? e.message : 'Не вдалося видалити замовлення.');
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      await updateOrder(selected.id, {
        status: selected.status,
        expectedStatus: selected.status,
        expectedUpdatedAt: selected.updatedAt,
        paymentStatus,
        paymentMethod: view === 'payment' && paymentMethod ? paymentMethod : undefined,
        trackingNumber: trackingPage(selected.deliveryMethod) ? tracking.trim() || null : undefined,
        comment,
        city,
        address,
      });
      await refreshOrders();
      fill(await getOrder(selected.id));
      setView('detail');
      setMessage('Замовлення оновлено.');
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof Error ? e.message : 'Не вдалося зберегти.');
    } finally {
      setBusy(false);
    }
  }
  async function changeStatus(e: FormEvent, next: OrderStatus) {
    e.preventDefault();
    if (!selected || busy || selected.npState === 'pending' || !orderTransitions(selected.status, selected.deliveryMethod).includes(next)) return;
    if (next === 'CANCELED' && selected.trackingNumber && !carrierChecked) return;
    const order = selected;
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      await updateOrderStatus(order.id, {
        status: next, expectedStatus: order.status, expectedUpdatedAt: order.updatedAt,
      });
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : 'Не вдалося змінити статус.');
      setBusy(false);
      return;
    }
    setView('detail');
    setSelected({ ...order, status: next });
    setMessage(next === 'CANCELED' ? 'Замовлення скасовано. Товари повернуто в залишки.' : 'Статус замовлення оновлено.');
    try {
      await refreshOrders();
      fill(await getOrder(order.id));
    } catch {
      setMessage('Статус збережено. Щоб отримати актуальні дані, онови картку.');
    } finally {
      setBusy(false);
    }
  }
  const available = selected ? orderTransitions(selected.status, selected.deliveryMethod) : [];
  const nextStatuses = available.filter(value => value !== 'CANCELED');
  const canCancel = available.includes('CANCELED') && selected?.npState !== 'pending';
  const delivered = selected?.status === 'DELIVERED';
  const canceled = selected?.status === 'CANCELED';
  const fulfillmentLocked = delivered || canceled;
  const trackable = selected && trackingPage(selected.deliveryMethod);
  return (
    <>
      {message && !selected && (
        <p
          role={failed ? 'alert' : 'status'}
          className={css.status + (failed ? ' ' + css.error : '')}
        >
          {message}
        </p>
      )}
      <div>
        <section className={css.panel}>
          <h2>Оформлення замовлень</h2>
          <div className={css.toolbar}>
            <select
              aria-label="Фільтр за статусом"
              value={filter}
              disabled={busy}
              onChange={e => {
                setFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Усі статуси</option>
              {Object.entries(statusLabels).filter(([key]) => key !== 'PAID').map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <button
              className={css.button}
              disabled={busy}
              onClick={() => void refetch()}
            >
              Оновити список
            </button>
          </div>
          {isPending && <p role="status">Завантаження замовлень…</p>}
          {error && (
            <p role="alert" className={css.error}>
              {error.message}
            </p>
          )}
          {data?.items.length === 0 && <p>Замовлень із цим статусом немає.</p>}
          <ul>
            {data?.items.map(o => (
              <li
                className={
                  css.row + (selected?.id === o.id ? ' ' + css.selected : '')
                }
                key={o.id}
              >
                <strong>
                  {o.customerName} · {money(o.total)}
                </strong>
                <p>
                  {new Date(o.createdAt).toLocaleString('uk-UA', {
                    timeZone: 'Europe/Kyiv',
                  })}{' '}
                  · {orderStatusLabel(o.status, o.deliveryMethod)} · Оплата: {paymentState(o)}
                  {o.comment?.startsWith('Передзвоніть мені') && <strong> · Передзвоніть мені</strong>}
                </p>
                <p>
                  {o.customerPhone} · {o.city}
                </p>
                <button
                  className={css.button}
                  disabled={busy}
                  onClick={() => void open(o.id)}
                >
                  Відкрити замовлення
                </button>
              </li>
            ))}
          </ul>
          {data && data.total > 20 && (
            <div className={css.actions}>
              <button
                className={css.button}
                disabled={busy || page === 1}
                onClick={() => setPage(page - 1)}
              >
                Назад
              </button>
              <span>
                {page} / {Math.ceil(data.total / 20)}
              </span>
              <button
                className={css.button}
                disabled={busy || page * 20 >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Далі
              </button>
            </div>
          )}
        </section>
        <EditPanel
          title={selected ? viewTitles[view] + ' №' + selected.id.slice(0, 8) : 'Картка замовлення'}
          modalOnly
          editing={Boolean(selected)}
          busy={busy}
          message={message}
          failed={failed}
          onDismiss={() => { setSelected(null); setView('detail'); setMessage(''); }}
        >
          {selected && view === 'detail' && (
            <>
              <p><strong>{orderStatusLabel(selected.status, selected.deliveryMethod)}</strong> · {paymentState(selected)}</p>
              <div className={css.actions} aria-label="Дії із замовленням">
                <button type="button" className={css.button} disabled={busy || selected.npState === 'pending' || !nextStatuses.length}
                  onClick={() => { show('status'); setStatus(nextStatuses[0]); }}>Змінити статус</button>
                <button type="button" className={css.button} disabled={busy} onClick={() => show('delivery')}>Доставка та ТТН</button>
                <button type="button" className={css.button} disabled={busy} onClick={() => show('payment')}>Оплата</button>
                {canCancel && <button type="button" className={css.button + ' ' + css.danger} disabled={busy} onClick={() => show('cancel')}>Скасувати замовлення</button>}
              </div>
              {selected.npState === 'pending' && <p role="status">Спершу звірте результат створення ТТН у Новій пошті й оновіть картку.</p>}
              <p>{selected.customerName}</p>
              <p>
                <a href={'tel:' + selected.customerPhone}>
                  {selected.customerPhone}
                </a>{' '}
                ·{' '}
                <a href={'mailto:' + selected.customerEmail}>
                  {selected.customerEmail}
                </a>
              </p>
              <p className={css.muted}>
                Доставка: {deliveryLabel(selected.deliveryMethod)}
              </p>
              <table className={css.orderItems}>
                <caption>Товари замовлення</caption>
                <thead>
                  <tr>
                    <th>Товар</th>
                    <th>К-ть</th>
                    <th>Сума</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.items.map(i => (
                    <tr key={i.productId}>
                      <td>
                        {i.name}
                        <br />
                        <span className={css.muted}>{i.sku}</span>
                      </td>
                      <td>{i.quantity}</td>
                      <td>{money(Number(i.price) * i.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                <strong>Разом: {money(selected.total)}</strong>
              </p>
              {selected.deliveryMethod.startsWith('nova_poshta:') && selected.trackingNumber &&
                <NovaTrackingStatus orderId={selected.id} number={selected.trackingNumber} admin />}
              <div className={css.actions}>
                <button type="button" className={css.button} disabled={busy} onClick={() => void open(selected.id)}>Оновити картку</button>
                {canDelete && <button type="button" className={css.button + ' ' + css.danger} disabled={busy} onClick={() => void remove()}>Видалити з бази даних</button>}
              </div>
            </>
          )}
          {selected && view !== 'detail' && (
            <>
              <button type="button" className={css.button} disabled={busy} onClick={() => show('detail')}>← До картки замовлення</button>
              {view === 'status' && <form className={css.form} onSubmit={e => void changeStatus(e, status)}>
                <p>Поточний статус: <strong>{orderStatusLabel(selected.status, selected.deliveryMethod)}</strong></p>
                <label>Новий статус
                  <select value={status} disabled={busy} onChange={e => setStatus(e.target.value as OrderStatus)}>
                    {nextStatuses.map(s => <option key={s} value={s}>{orderStatusLabel(s, selected.deliveryMethod)}</option>)}
                  </select>
                </label>
                {status === 'SHIPPED' && <p className={css.muted}>Позначайте лише після фактичної передачі посилки перевізнику.</p>}
                {status === 'SHIPPED' && trackable && !selected.trackingNumber && <p role="status">Спочатку додайте номер у «Доставка та ТТН».</p>}
                <button className={css.button + ' ' + css.primary} disabled={busy || (status === 'SHIPPED' && !!trackable && !selected.trackingNumber)}>Зберегти статус</button>
              </form>}
              {view === 'cancel' && <form className={css.form} onSubmit={e => void changeStatus(e, 'CANCELED')}>
                <p>Замовлення залишиться в історії зі статусом «Скасовано». Товари повернуться в залишки.</p>
                {selected.paymentStatus === 'PAID' && <p><strong>Оплата не повертається автоматично.</strong> Оформіть повернення грошей окремо.</p>}
                {selected.trackingNumber && <label>
                  <input type="checkbox" checked={carrierChecked} disabled={busy} onChange={e => setCarrierChecked(e.target.checked)} />
                  Я перевірив, що посилку ще не передано, і окремо скасував ТТН у перевізника. OMEE не скасовує ТТН.
                </label>}
                <button className={css.button + ' ' + css.danger} disabled={busy || !canCancel || (!!selected.trackingNumber && !carrierChecked)}>Підтвердити скасування</button>
              </form>}
              {view === 'delivery' && selected.deliveryMethod.startsWith('nova_poshta:') && (
                <NovaShipment key={selected.id + selected.updatedAt} order={selected}
                  dirty={busy || city!==selected.city || address!==selected.address || tracking!==(selected.trackingNumber??'') ||
                     (!!paymentMethod && paymentMethod!==selected.paymentMethod) || status!==selected.status || paymentStatus!==selected.paymentStatus || comment!==selected.comment}
                  onCreated={async()=>{await open(selected.id);await refreshOrders();}} />
              )}
              {(view === 'delivery' || view === 'payment') && <form className={css.form} onSubmit={submit}>
                {view === 'delivery' && <fieldset className={css.orderSection} disabled={busy || fulfillmentLocked || selected.npState === 'pending'}>
                  <legend>Замовлення та отримання</legend>
                  {trackable ? (
                    <label>
                      Номер відправлення (ТТН)
                      <input
                        readOnly={selected.npState === 'issued'}
                        maxLength={40}
                        pattern="[A-Za-z0-9][A-Za-z0-9\-]{5,39}"
                        value={tracking}
                        onChange={e => setTracking(e.target.value)}
                      />
                    </label>
                  ) : selected.trackingNumber && (
                    <p>Номер відправлення (ТТН) — {selected.trackingNumber}</p>
                  )}
                  <label>
                    Місто
                    <input
                      required
                      readOnly={selected.npState === 'issued'}
                      maxLength={120}
                      value={city}
                      onChange={e => setCity(e.target.value)}
                    />
                  </label>
                  <label>
                    Адреса / відділення
                    <input
                      required
                      readOnly={selected.npState === 'issued'}
                      maxLength={300}
                      value={address}
                      onChange={e => setAddress(e.target.value)}
                    />
                  </label>
                  <label>
                    Примітка адміністратора
                    <textarea
                      maxLength={2000}
                      value={comment}
                      onChange={e => setComment(e.target.value)}
                    />
                  </label>
                </fieldset>}
                {view === 'payment' && <fieldset className={css.orderSection} disabled={busy || canceled || selected.npState === 'pending'}>
                  <legend>Оплата</legend>
                  {paymentState(selected) === 'Очікується післяплата' && <strong>Очікується післяплата · {money(selected.total)}</strong>}
                  {delivered ? (
                    <p>Спосіб оплати — {paymentMethodLabel(selected.paymentMethod)}</p>
                  ) : (
                    <label>
                      Спосіб оплати
                      <select disabled={selected.paymentMethod === 'liqpay' || !!selected.npState} value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as PaymentMethod | '')}>
                        {!paymentMethod && <option value="">{paymentMethodLabel(selected.paymentMethod)}</option>}
                        {Object.entries(paymentMethodLabels).map(([value, label]) => (
                          <option key={value} value={value}>{value === 'on_receipt' && selected.deliveryMethod.startsWith('nova_poshta:') ? 'Післяплата' : label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Стан оплати
                    <select disabled={selected.paymentMethod === 'liqpay'} value={paymentStatus} onChange={e => setPaymentStatus(e.target.value as PaymentStatus)}>
                      {Object.entries(paymentStatusLabels).map(([value, label]) => (
                        <option key={value} value={value}>{value === 'UNCONFIRMED' && paymentMethod === 'on_receipt' && selected.deliveryMethod.startsWith('nova_poshta:') && status !== 'CANCELED' ? 'Очікується післяплата' : label}</option>
                      ))}
                    </select>
                  </label>
                  <p className={css.muted}>Позначайте оплату після перевірки надходження коштів.</p>
                </fieldset>}
                {!canceled && (view === 'delivery' ? !fulfillmentLocked && selected.npState !== 'pending' : selected.paymentMethod !== 'liqpay' && selected.npState !== 'pending') && (
                  <button className={css.button + ' ' + css.primary} disabled={busy}>
                    {busy ? 'Збереження…' : 'Зберегти зміни'}
                  </button>
                )}
              </form>}
            </>
          )}
        </EditPanel>
      </div>
    </>
  );
}
