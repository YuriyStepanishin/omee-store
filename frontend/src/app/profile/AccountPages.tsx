'use client';
import Link from 'next/link';
import {useEffect,useState,type ReactNode} from 'react';
import NovaTrackingStatus from '@/components/DeliveryFields/NovaTrackingStatus';
import Pagination from '@/components/Storefront/Pagination';
import {useDesktop} from '@/hooks/useDesktop';
import {catalogPageSize} from '@/utils/pagination';
import {useInfiniteQuery,useQueryClient} from '@tanstack/react-query';
import {useAuthStore} from '@/store/auth';
import {fetchMyOrders,fetchFavorites} from '@/services/account';
import ProductCard from '@/components/ProductCard/ProductCard';
import ProductModal from '@/components/ProductModal/ProductModal';
import type {Product} from '@/types/store';
import {useCartStore} from '@/store/cart';
import css from './Account.module.css';
import {deliveryLabel,orderStatusLabel,paymentMethodLabel,paymentState,trackingPage} from '@/constants/order';
const money=(amount:string|number)=>new Intl.NumberFormat('uk-UA',{style:'currency',currency:'UAH'}).format(Number(amount));
function Account({title,children}:{title:string;children:ReactNode}) {
  const {user,loaded,error}=useAuthStore();
  return <main className={css.page}><nav className={css.nav} aria-label="Особистий кабінет"><Link href="/profile">Профіль</Link><Link href="/profile/orders">Мої замовлення</Link><Link href="/profile/wishlist">Список бажань</Link><Link href="/#catalog">До каталогу</Link></nav><h1>{title}</h1>
    {!loaded?<p role="status">Перевіряємо сесію…</p>:!user?<><p>{error||'Увійдіть, щоб переглянути свій кабінет.'}</p><Link className={css.button} href="/login">Увійти</Link></>:children}
  </main>;
}
function useAccountList<T extends {id:string}>(
  name: string, size: number,
  load: (page:number,limit:number)=>Promise<{items:T[];total:number;page:number}>
) {
  const user = useAuthStore(state => state.user);
  const desktop = useDesktop();
  const [page, setPage] = useState(1);
  const current = desktop ? page : 1;
  const query = useInfiniteQuery({
    queryKey: [name, user?.id, 'list', desktop, size, current],
    enabled: Boolean(user),
    initialPageParam: current,
    queryFn: ({pageParam}) => load(pageParam, size),
    getNextPageParam: last => last.page * size < last.total ? last.page + 1 : undefined,
    refetchOnMount: 'always', refetchOnWindowFocus: 'always',
  });
  const pages = query.data?.pages;
  const total = pages?.[0]?.total ?? 0;
  const items = [...new Map(pages?.flatMap(p => p.items.map(item => [item.id, item] as const))).values()];
  useEffect(() => {
    if (desktop && pages && !items.length && page > 1) setPage(page - 1);
  }, [desktop, pages, items.length, page]);
  const controls = <Pagination label={name === 'favorites' ? 'Сторінки списку бажань' : 'Сторінки замовлень'}
    page={desktop ? page : pages?.length ?? 1} total={total} size={size} shown={items.length}
    busy={query.isFetching} onChange={next => {
      if (!desktop) { void query.fetchNextPage(); return; }
      setPage(next);
      window.scrollTo({top:0});
    }}/>;
  return {query, items, controls};
}

export function MyOrders() {
  const {query,items,controls}=useAccountList('my-orders',20,fetchMyOrders);
  const [trackingOpen,setTrackingOpen]=useState<Record<string,boolean>>({});
  return <Account title="Мої замовлення">
    {query.isPending&&<p role="status">Завантажуємо замовлення…</p>}
    {query.isError&&<p role="alert" className={css.error}>{query.error.message}</p>}
    {query.data && <>
      {items.length === 0 && <p>Тут поки немає замовлень. Замовлення, оформлені після входу, зберігатимуться в цьому розділі.</p>}
      {items.map(order => {
        const tracker = trackingPage(order.deliveryMethod);
        return <details className={css.order} key={order.id} onToggle={event => {
          const open=event.currentTarget.open;
          setTrackingOpen(current => ({...current,[order.id]:open}));
        }}>
          <summary>№ {order.id.slice(0,8)} · {new Date(order.createdAt).toLocaleDateString('uk-UA')} · {orderStatusLabel(order.status, order.deliveryMethod)} · {money(order.total)}</summary>
          <ul>{order.items.map((item,index) => <li key={`${item.sku}-${index}`}>
            <span>{item.name}<small>Артикул: {item.sku}</small></span>
            <span>{item.quantity} × {money(item.price)}</span>
          </li>)}</ul>
          <dl className={css.orderDetails}>
            <dt>Отримання</dt><dd>{deliveryLabel(order.deliveryMethod)} · {order.city}, {order.address}</dd>
            <dt>Оплата</dt><dd>{paymentMethodLabel(order.paymentMethod)} · {paymentState(order)}</dd>
            {order.trackingNumber && <>
              <dt>Номер відправлення</dt>
              <dd><strong>{order.trackingNumber}</strong>{tracker && <> <a href={tracker} target="_blank" rel="noopener noreferrer">Відстежити у перевізника ↗</a></>}</dd>
            </>}
            {trackingOpen[order.id] && order.deliveryMethod.startsWith('nova_poshta:') && order.trackingNumber && <>
              <dt>Відстеження</dt><dd><NovaTrackingStatus orderId={order.id} number={order.trackingNumber} /></dd>
            </>}
            <dt>Номер замовлення</dt><dd>{order.id}</dd>
          </dl>
        </details>;
      })}
      {controls}
    </>}
  </Account>;
}
export function Wishlist() {
  const user=useAuthStore(state=>state.user);
  const desktop=useDesktop();
  const {query,items,controls}=useAccountList('favorites',catalogPageSize,fetchFavorites);
  const [selected,setSelected]=useState<Product|null>(null);
  const [startWithReviews,setStartWithReviews]=useState(false);
  const [added,setAdded]=useState('');
  const addToCart=useCartStore(state=>state.addToCart);
  const client=useQueryClient();
  useEffect(() => {
    if (selected && query.data && !items.some(product => product.id === selected.id)) {
      setSelected(null);
    }
  }, [query.data, selected, items]);
  function add(product: Product, sourceProductId = product.id) {
    addToCart(sourceProductId);
    setAdded(product.id);
  }
  return <Account title="Список бажань">
    {query.isPending&&<p role="status">Завантажуємо список…</p>}
    {query.isError&&<p role="alert" className={css.error}>{query.error.message}</p>}
    {query.data&&<>{items.length===0&&<p>Список порожній. Натисніть сердечко біля товару, щоб зберегти його тут.</p>}<ul className={css.grid}>{items.map(product=><ProductCard key={product.id} product={product} busy={false} added={added===product.id} onAdd={sourceProductId=>add(product,sourceProductId)} onOpen={section=>{setStartWithReviews(section==='reviews');setSelected(product);}}/>)}</ul>{controls}</>}
    <button className={css.button} onClick={()=>{void client.invalidateQueries({queryKey:['favorites',user?.id]});}}>Оновити список</button>
    {selected&&<ProductModal product={selected} busy={false} added={added===selected.id} onAdd={sourceProductId=>add(selected,sourceProductId)} onClose={()=>setSelected(null)} startWithReviews={startWithReviews}/>}
  </Account>;
}
