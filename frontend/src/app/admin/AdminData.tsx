'use client';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { http } from '@/services/http';
import css from './Admin.module.css';

export { default as Overview } from "./DashboardOverview";

export function Customers() {
  const [page,setPage] = useState(1);
  const query = useQuery({queryKey:['admin','customers',page],queryFn:async()=>(await http.get<{items:{id:string;name:string;email:string;phone:string|null;loyalty_points:number}[]}>('/admin/customers',{params:{page}})).data});
  return <section className={css.panel}><h2>Клієнти</h2>
    {query.isPending && <p role="status">Завантаження…</p>}
    {query.isError && <p role="alert">{query.error.message}</p>}
    {query.data && <>{query.data.items.length === 0 && <p>На цій сторінці клієнтів немає.</p>}{query.data.items.map(customer=><div className={css.row} key={customer.id}><h3>{customer.name}</h3><p>{customer.email}</p>{customer.phone && <p>{customer.phone}</p>}<p>Бонусні бали: <strong>{customer.loyalty_points}</strong></p></div>)}</>}
    <div className={css.actions}><button className={css.button} disabled={page===1||query.isFetching} onClick={()=>setPage(page-1)}>Назад</button><span>Сторінка {page}</span><button className={css.button} disabled={query.isFetching||!query.data||query.data.items.length<50} onClick={()=>setPage(page+1)}>Далі</button></div>
  </section>;
}

export function Settings() {
  const query = useQuery({queryKey:['admin','settings'],queryFn:async()=>(await http.get<{emailRecoveryConfigured:boolean; altegioConfigured:boolean}>('/admin/settings')).data});
  return <div className={css.form}>
  <AltegioSettings configured={query.data?.altegioConfigured} error={query.error?.message} />
  <section className={css.panel}><h2>Авторизація</h2><p>Спільний вхід через email і пароль. Роль перевіряє сервер.</p>
    {query.data && <p>Відновлення пароля поштою: {query.data.emailRecoveryConfigured ? 'налаштовано' : 'очікує підключення пошти'}.</p>}
  </section>
  </div>;
}

type AltegioWarehouse = { id: string; title: string };
type AltegioCheck = {
  locationId: string;
  productCount: number;
  products: { id: string; title: string }[];
  warehouses: AltegioWarehouse[];
  warehouse: AltegioWarehouse | null;
  product?: { id: string; title: string; stock: number | null };
};

function AltegioSettings({ configured, error }: { configured?: boolean; error?: string }) {
  const [productId, setProductId] = useState('');
  const [products, setProducts] = useState<AltegioCheck['products']>([]);
  const sync = useMutation({
    mutationFn: async (id: string) => (await http.post<{ id: string; stock: number }>(
      `/admin/settings/altegio/${id}/sync`
    )).data,
  });
  const check = useMutation({
    onSuccess: (data: AltegioCheck) => setProducts(data.products ?? []),
    mutationFn: async (id: string) =>
      (await http.get<AltegioCheck>('/admin/settings/altegio', {
        params: id ? { productId: id } : undefined,
      })).data,
  });

  return <section className={css.panel}>
    <h2>Підключення</h2>
    {error && <p role="alert">{error}</p>}
    {configured === undefined && !error && <p role="status">Завантажуємо налаштування Altegio…</p>}
    {configured && <form className={css.form} onSubmit={event => { event.preventDefault(); check.mutate(productId.trim()); }}>
      <div className={css.actions}>
        <label>
          {products.length ? 'Товар в Altegio' : 'ID товару в Altegio (необов’язково)'}
          {products.length ? <select value={productId} disabled={check.isPending}
            onChange={event => { setProductId(event.target.value); check.reset(); }}>
            <option value="">Оберіть товар для перевірки залишку</option>
            {products.map(product => <option key={product.id} value={product.id}>{product.title} (ID {product.id})</option>)}
          </select> :
          <input
            value={productId}
            onChange={event => { setProductId(event.target.value); check.reset(); }}
            disabled={check.isPending}
            inputMode="numeric"
            pattern="[1-9][0-9]*"
          />}
        </label>
        <button className={css.button} disabled={check.isPending}>
          {check.isPending ? 'Перевіряємо…' : productId ? 'Перевірити залишок' : 'Перевірити підключення'}
        </button>
      </div>
    </form>}
    {configured === false && <p>Додайте токени та ID філії в налаштування сервера.</p>}
    {check.isError && <p role="alert">{check.error.message}</p>}
    {check.data && <div role="status">
      <p>Є доступ до філії №{check.data.locationId}. Товарів у каталозі — {check.data.productCount}.</p>
      {check.data.warehouse
        ? <p>Склад — {check.data.warehouse.title} (ID {check.data.warehouse.id}).</p>
        : <p>{check.data.warehouses.length
          ? `Вкажіть ID потрібного складу в налаштуваннях сервера. Доступні склади — ${check.data.warehouses.map(({ title, id }) => `${title} (ID ${id})`).join(', ')}.`
          : 'Для цієї філії Altegio не повернув жодного складу.'}</p>}
      {check.data.product && <p>
        {check.data.product.title} (ID {check.data.product.id}) — {check.data.product.stock === null
          ? 'Altegio не повернув залишок для цього складу.'
          : `${check.data.product.stock} од. продажу`}
      </p>}
      {check.data.product && check.data.product.stock !== null && <button type="button" className={css.button}
        disabled={sync.isPending} onClick={() => sync.mutate(productId)}>Синхронізувати залишок OMEE за ID</button>}
      {sync.variables === productId && sync.isError && <p role="alert">{sync.error.message}</p>}
      {sync.isSuccess && sync.data.id === productId && <p>Збережено в OMEE — {sync.data.stock} шт.</p>}
    </div>}
  </section>;
}
