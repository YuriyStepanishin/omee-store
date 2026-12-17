'use client';
import Image from 'next/image';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PaymentMarks, usePaymentOptions } from '@/components/LiqPayLogo/PaymentMarks';
import { openLiqPay, type Checkout } from '@/services/liqpay';
import CartIcon from '@/components/CartIcon/CartIcon';
import DeliveryFields, {
  initialDeliverySelection,
} from '@/components/DeliveryFields/DeliveryFields';
import ProductPhoto from '@/components/ProductPhoto/ProductPhoto';
import { packagingLabel, withPackaging } from '@/components/ProductCard/productPackaging';
import { canAddProduct } from '@/components/ProductCard/ProductCard';
import { useShallow } from 'zustand/react/shallow';
import { useCartStore } from '@/store/cart';
import { checkoutOrder, fetchStoreInfo, fetchCartProducts } from '@/services/storeApi';
import {
  DELIVERY_CARRIERS,
  DELIVERY_TYPE_LABELS,
  PICKUP_POINT,
} from '@/constants/delivery';
import type { PaymentPayload, Product } from '@/types/store';
import css from './CartModal.module.css';

type Step = 'cart' | 'details' | 'confirm' | 'done';
type Mode = 'delivery' | 'pickup';

const defaults: PaymentPayload = {
  fullName: '',
  phone: '',
  email: '',
  city: '',
  address: '',
  method: 'on_receipt',
  callback: false,
  deliveryCarrier: 'nova_poshta',
  deliveryType: 'branch',
};

const contactFields = [
  { key: 'fullName', label: 'Ім’я та прізвище', type: 'text', auto: 'name' },
  { key: 'phone', label: 'Телефон', type: 'tel', auto: 'tel' },
  { key: 'email', label: 'Email', type: 'email', auto: 'email' },
] as const;

const stepTitles: Record<Step, string> = {
  cart: 'Кошик',
  details: 'Дані та отримання',
  confirm: 'Підтвердження',
  done: 'Замовлення прийнято',
};

const money = (value: number) =>
  new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' }).format(
    value
  );
const maxQty = (product: Product) => Math.min(99, product.stock || 99);

function LiqPayMethod() {
  return (
    <span className={css.paymentProvider}>
      <Image src="/payments/liqpay-symbol.svg" width={18} height={18} alt="" unoptimized />
      LiqPay
    </span>
  );
}

function PaymentChoice({ title, checked, disabled, onChange, provider, children }: {
  title: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  provider?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <label className={css.paymentChoice} data-selected={checked} data-disabled={disabled || undefined}>
      <input type="radio" name="payment" checked={checked} disabled={disabled} onChange={onChange}
        aria-labelledby={id} aria-describedby={children ? id + '-detail' : undefined} />
      <span className={css.paymentChoiceBody}>
        <span className={css.paymentChoiceHeading}>
          <strong id={id}>{title}</strong>
          {provider}
        </span>
        {children && <span className={css.paymentChoiceDetail} id={id + '-detail'}>{children}</span>}
      </span>
    </label>
  );
}

function PaymentBrandRow({ methods }: { methods?: string[] }) {
  if (!methods?.length) return null;
  return <span className={css.paymentBrands}><PaymentMarks methods={methods} /></span>;
}

const emptyCart: ReturnType<typeof useCartStore.getState>['items'] = [];

export default function CartModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const queryClient = useQueryClient();
  const { items, isOpen, closeCart, changeQty, removeFromCart, clearCart, syncing } =
    useCartStore(useShallow(state => ({
      items: state.isOpen ? state.items : emptyCart,
      isOpen: state.isOpen,
      syncing: state.isOpen && state.syncing,
      closeCart: state.closeCart,
      changeQty: state.changeQty,
      removeFromCart: state.removeFromCart,
      clearCart: state.clearCart,
    })));
  const {
    data: catalog,
    error: catalogError,
    refetch,
  } = useQuery({
    queryKey: ['catalog', 'info'],
    queryFn: fetchStoreInfo,
    enabled: isOpen,
  });
  const cartIds = isOpen ? items.map(item => item.productId).sort() : [];
  const cartProducts=useQuery({queryKey:['cart-products',cartIds],queryFn:()=>fetchCartProducts(cartIds),enabled:isOpen&&cartIds.length>0,staleTime:30_000});
  const [acceptedOffer,setAcceptedOffer]=useState<string>();
  const offerVersion=catalog?.info.offerVersion;
  const needsConsent=Boolean(offerVersion && offerVersion!==acceptedOffer);
  const [step, setStep] = useState<Step>('cart');
  const [mode, setMode] = useState<Mode>('delivery');
  const [form, setForm] = useState(defaults);
  const [checkout, setCheckout] = useState<Checkout>();
  const paymentOptions = usePaymentOptions(isOpen);
  const onlineAvailable = Boolean(paymentOptions.data?.enabled && !paymentOptions.isError);
  const activeMethods = onlineAvailable ? paymentOptions.data?.methods : undefined;
  const onlineMethodsText = [
    ['card', 'Банківська картка'], ['gpay', 'Google Pay'], ['apay', 'Apple Pay'],
  ].filter(([code]) => activeMethods?.includes(code)).map(([, label]) => label).join(' · ');
  const codAvailable = mode === 'delivery' && form.deliveryCarrier === 'nova_poshta';
  const method = form.method === 'on_receipt' && !codAvailable ? 'on_confirmation' : form.method;
  const paymentTitle = method === 'on_confirmation' ? 'Після підтвердження менеджером' : method === 'on_receipt' ? 'Післяплата' : method === 'liqpay' ? 'Оплата онлайн' : 'Переказ за реквізитами';
  const callbackTitle = form.callback ? 'Передзвоніть мені' : 'Можна без дзвінка';
  const online = form.method === 'liqpay';
  const [deliverySelection, setDeliverySelection] = useState(initialDeliverySelection);
  const [busyState, setBusy] = useState(false);
  const busy=busyState||syncing;
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!isOpen) {
      if (element.open) element.close();
      return;
    }
    if (!element.open) element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setStep('cart');
      setError('');
    }
  }, [isOpen]);

  const productsLoaded = isOpen && cartProducts.isSuccess;
  const lines = productsLoaded ? items.map(item => {
    const base = cartProducts.data?.products.find(product =>
      product.id === item.productId ||
      product.variants?.some(variant => variant.sourceProductId === item.productId)
    );
    if (!base) return { ...item, product: undefined };
    const variant = base.variants?.find(option => option.sourceProductId === item.productId);
    if (!variant) {
      return { ...item, product: base.variants?.length ? undefined : base };
    }
    const chosen = withPackaging(base, variant);
    const title = variant.volume == null ? chosen.title : `${chosen.title} · ${packagingLabel(variant)}`;
    return { ...item, product: { ...chosen, title } };
  }) : [];
  const ready = Boolean(catalog) && (items.length === 0 || productsLoaded);
  const orderable = lines.flatMap(line =>
    line.product &&
    canAddProduct(line.product) &&
    line.qty <= maxQty(line.product)
      ? [{ ...line, product: line.product }]
      : []
  );
  const canOrder =
    ready && lines.length > 0 && orderable.length === lines.length;
  const total = orderable.reduce(
    (sum, line) => sum + line.product.price * line.qty,
    0
  );
  const pickupAddress = catalog?.info.address || PICKUP_POINT.address;
  const carrier = DELIVERY_CARRIERS.find(c => c.id === form.deliveryCarrier);

  const receipt =
    mode === 'pickup'
      ? `Самовивіз: ${pickupAddress}`
      : `${carrier?.name ?? ''} · ${DELIVERY_TYPE_LABELS[form.deliveryType ?? 'branch']} · ${form.city}, ${form.address}`;

  function goToDetails() {
    if (canOrder) setStep('details');
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canOrder) return;
    if (mode === 'delivery' && (!form.city.trim() || !form.address.trim())) {
      setError('Вкажіть населений пункт і адресу отримання.');
      return;
    }
    setError('');
    setAcceptedOffer(undefined);
    setStep('confirm');
  }

  async function confirmOrder() {
    if (lock.current || !canOrder || needsConsent) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const { city, point, manual } = deliverySelection;
      const directoryRefs =
        form.deliveryCarrier === 'nova_poshta' && !manual && city && point
          ? { deliveryCityRef: city.id, deliveryPointRef: point.id }
          : {};
      const payment =
        mode === 'pickup'
          ? {
              ...form,
              city: PICKUP_POINT.city,
              address: pickupAddress,
              deliveryCarrier: 'pickup' as const,
              deliveryType: 'pickup' as const,
            }
          : { ...form, ...directoryRefs };
      const order = await checkoutOrder({
        acceptedOffer,
        items: orderable.map(({ productId, qty }) => ({ productId, qty })),
        payment: { ...payment, method },
      });
      setCheckout(order.checkout);
      setResult(
        `${order.message} Номер: ${order.orderId}. Сума: ${money(order.amount)}`
      );
      clearCart();
      setStep('done');
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      await queryClient.invalidateQueries({ queryKey: ['cart-products'] });
      await queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      if (order.checkout) openLiqPay(order.checkout);
    } catch (caught) {
      void refetch();
      setError(
        caught instanceof Error
          ? caught.message
          : 'Не вдалося надіслати замовлення.'
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={css.dialog}
      aria-labelledby="cart-modal-title"
      onClose={closeCart}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const r = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < r.left ||
          event.clientX > r.right ||
          event.clientY < r.top ||
          event.clientY > r.bottom
        )
          closeCart();
      }}
    >
      <button
        type="button"
        className={css.close}
        aria-label="Закрити кошик"
        onClick={closeCart}
      >
        <svg
          className={css.closeIcon}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m6 6 12 12M18 6 6 18"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {isOpen && (
        <div className={css.body}>
          <h2 id="cart-modal-title" className={css.title}>
            <CartIcon className={css.titleIcon} />
            {stepTitles[step]}
          </h2>

          {(catalogError || cartProducts.error) && (
            <div role="alert" className={css.notice}>
              {(catalogError || cartProducts.error)?.message}{' '}
              <button
                type="button"
                className={css.link}
                onClick={() => {
                  if (catalogError) void refetch();
                  if (cartProducts.error) void cartProducts.refetch();
                }}
              >
                Спробувати ще раз
              </button>
            </div>
          )}
          {!ready && !catalogError && !cartProducts.error && items.length > 0 && (
            <p role="status">Завантаження кошика…</p>
          )}

          {step === 'cart' && (
            <>
              {syncing&&<p role="status">Завантажуємо кошик акаунта…</p>}
              {!items.length && !syncing && (
                <p className={css.empty}>
                  Кошик порожній. Оберіть товари в каталозі.
                </p>
              )}
              <ul className={css.list}>
                {lines.map(line => {
                  const { product } = line;
                  const unavailable =
                    ready && (!product || !canAddProduct(product));
                  return (
                    <li key={line.productId} className={css.item}>
                      {product ? (
                        <ProductPhoto
                          className={css.photo}
                          image={product.image}
                          images={product.images}
                          alt={product.title}
                        />
                      ) : (
                        <div className={css.photo} aria-hidden="true" />
                      )}
                      <div className={css.info}>
                        <p className={css.meta}>
                          {product
                            ? [product.brand, product.category]
                                .filter(Boolean)
                                .join(' · ')
                            : ''}
                        </p>
                        <h3>{product?.title ?? 'Товар більше недоступний'}</h3>
                        {product && (
                          <p className={css.meta}>Артикул: {product.sku}</p>
                        )}
                        {product && !unavailable && (
                          <p>{money(product.price)} / шт.</p>
                        )}
                        {unavailable && (
                          <p className={css.warning} role="alert">
                            Недоступний для замовлення — видаліть його з кошика.
                          </p>
                        )}
                      </div>
                      <div className={css.side}>
                        {product && !unavailable && (
                          <div className={css.qty}>
                            <button
                              type="button"
                              aria-label={`Зменшити кількість: ${product.title}`}
                              disabled={busy || line.qty <= 1}
                              onClick={() =>
                                changeQty(line.productId, line.qty - 1)
                              }
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={maxQty(product)}
                              step={1}
                              value={line.qty}
                              disabled={busy}
                              aria-label={`Кількість: ${product.title}`}
                              onChange={event =>
                                changeQty(
                                  line.productId,
                                  Math.min(
                                    Number(event.target.value),
                                    maxQty(product)
                                  )
                                )
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Збільшити кількість: ${product.title}`}
                              disabled={busy || line.qty >= maxQty(product)}
                              onClick={() =>
                                changeQty(line.productId, line.qty + 1)
                              }
                            >
                              +
                            </button>
                          </div>
                        )}
                        {product && !unavailable && (
                          <strong>{money(product.price * line.qty)}</strong>
                        )}
                        <button
                          type="button"
                          className={css.link}
                          disabled={busy}
                          onClick={() => removeFromCart(line.productId)}
                        >
                          Видалити
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {items.length > 0 && (
                <div className={css.footer}>
                  <p className={css.total}>Разом: {productsLoaded ? money(total) : '—'}</p>
                  <button
                    type="button"
                    className={css.primary}
                    disabled={!canOrder}
                    onClick={goToDetails}
                  >
                    Оформити замовлення
                  </button>
                </div>
              )}
            </>
          )}

          {step === 'details' && (
            <form className={css.form} onSubmit={review}>
              <fieldset className={css.modes}>
                <legend>Спосіб отримання</legend>
                <label>
                  <input
                    type="radio"
                    name="receipt-mode"
                    checked={mode === 'delivery'}
                    onChange={() => setMode('delivery')}
                  />
                  Доставка
                </label>
                <label>
                  <input
                    type="radio"
                    name="receipt-mode"
                    checked={mode === 'pickup'}
                    onChange={() => setMode('pickup')}
                  />
                  Самовивіз
                </label>
              </fieldset>
              {mode === 'delivery' ? (
                <DeliveryFields
                  form={form}
                  onChange={setForm}
                  selection={deliverySelection}
                  onSelectionChange={setDeliverySelection}
                  disabled={busy}
                />
              ) : (
                <div className={css.pickup}>
                  <strong>KATYA MUSIYCHUK STUDIO</strong>
                  <p>{pickupAddress}</p>
                  <p>
                    Після підтвердження замовлення ми повідомимо, коли його
                    можна забрати.
                  </p>
                </div>
              )}
              {contactFields.map(field => (
                <label key={field.key} className={css.field}>
                  {field.label}
                  <input
                    type={field.type}
                    autoComplete={field.auto}
                    value={form[field.key]}
                    maxLength={120}
                    required
                    onChange={event =>
                      setForm({ ...form, [field.key]: event.target.value })
                    }
                  />
                </label>
              ))}
              <fieldset className={css.paymentChoices} disabled={busy}>
                <legend>Спосіб оплати</legend>
                {(onlineAvailable || online) && (
                  <PaymentChoice title="Оплата онлайн" checked={online} disabled={!onlineAvailable}
                    provider={<LiqPayMethod />} onChange={() => setForm({...form, method:'liqpay'})}>
                    {onlineAvailable ? <>
                      {onlineMethodsText && <span>{onlineMethodsText}</span>}
                      <PaymentBrandRow methods={activeMethods} />
                      <span>Спосіб оплати оберете на сторінці LiqPay.</span>
                    </> : <span>Онлайн-оплата зараз недоступна. Оберіть інший спосіб.</span>}
                  </PaymentChoice>
                )}
                <PaymentChoice title={codAvailable ? 'Післяплата' : 'Після підтвердження менеджером'}
                  checked={method === 'on_receipt' || method === 'on_confirmation'}
                  onChange={() => setForm({...form, method:'on_receipt'})}>
                  {method === 'on_receipt' && (
                    <span>Без авансу. При отриманні ви сплачуєте {money(total)} за товари, доставку й комісію за післяплату за тарифами перевізника.</span>
                  )}
                </PaymentChoice>
                <PaymentChoice title="Переказ за реквізитами" checked={method === 'bank_transfer'}
                  onChange={() => setForm({...form, method:'bank_transfer'})}>
                  {method === 'bank_transfer' && <span>Менеджер надасть реквізити після оформлення замовлення.</span>}
                </PaymentChoice>
              </fieldset>
              <fieldset className={css.modes} disabled={busy}>
                <legend>Підтвердження замовлення</legend>
                <label><input type="radio" name="callback" checked={!form.callback}
                  onChange={() => setForm({...form, callback:false})}/>Можна без дзвінка</label>
                <label><input type="radio" name="callback" checked={!!form.callback}
                  onChange={() => setForm({...form, callback:true})}/>Передзвоніть мені</label>
              </fieldset>
              {error && <p className={css.warning} role="alert">{error}</p>}
              <div className={css.actions}>
                <button
                  type="button"
                  className={css.secondary}
                  onClick={() => setStep('cart')}
                >
                  ← До кошика
                </button>
                <button type="submit" className={css.primary} disabled={busy || !canOrder}>
                  Перевірити замовлення
                </button>
              </div>
            </form>
          )}

          {step === 'confirm' && (
            <>
              <ul className={css.summary}>
                {orderable.map(line => (
                  <li key={line.productId}>
                    <span>
                      {line.product.title} × {line.qty}
                    </span>
                    <strong>{money(line.product.price * line.qty)}</strong>
                  </li>
                ))}
              </ul>
              <dl className={css.review}>
                <dt>Отримання</dt>
                <dd>{receipt}</dd>
                <dt>Отримувач</dt>
                <dd>
                  {form.fullName}, {form.phone}, {form.email}
                </dd>
                <dt>Оплата</dt>
                <dd>
                  {method === 'liqpay' ? <span className={css.paymentReview}>
                    <span className={css.paymentChoiceHeading}><strong>{paymentTitle}</strong><LiqPayMethod /></span>
                    <PaymentBrandRow methods={activeMethods} />
                  </span> : <>{paymentTitle}{method === 'on_receipt' && ' · Комісію за післяплату сплачує покупець.'}</>}
                </dd>
                <dt>Підтвердження</dt><dd>{callbackTitle}</dd>
                {mode === 'delivery' && <><dt>Доставка</dt><dd>За тарифами перевізника</dd></>}
              </dl>
              <p className={css.total}>За товари: {money(total)}</p>
              {offerVersion && <div className={css.consent}>
                <input type="checkbox" id="offer-consent" checked={acceptedOffer===offerVersion} disabled={busy}
                  onChange={e=>setAcceptedOffer(e.target.checked?offerVersion:undefined)}/>
                <div><label htmlFor="offer-consent">Погоджуюся з умовами </label>
                  <a href={`/offer?version=${offerVersion}`} target="_blank" rel="noopener noreferrer">публічної оферти</a>
                </div>
              </div>}
              {error && (
                <p role="alert" className={css.warning}>
                  {error}
                </p>
              )}
              <div className={css.actions}>
                <button
                  type="button"
                  className={css.secondary}
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setStep('details');
                  }}
                >
                  ← Змінити дані
                </button>
                <button
                  type="button"
                  className={css.primary}
                  disabled={busy || !canOrder || needsConsent}
                  onClick={() => void confirmOrder()}
                >
                  {busy
                    ? 'Надсилання…'
                    : online ? `Перейти до оплати ${money(total)}` : `Підтвердити замовлення на ${money(total)}`}
                </button>
              </div>
            </>
          )}

          {step === 'done' && (
            <>
              <p role="status" aria-live="polite" className={css.done}>
                {result}
              </p>
              <div className={css.actions}>
                <button
                  type="button"
                  className={css.primary}
                  onClick={closeCart}
                >
                  Закрити
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
