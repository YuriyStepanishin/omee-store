'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useQuery, useMutation, useQueryClient} from '@tanstack/react-query';
import {http} from '@/services/http';
import css from '../Admin.module.css';
import styles from './Altegio.module.css';

type Variant = {
  id:string; crmId:string|null; name:string; sku:string; packaging:string;
  stock:number; published:boolean; reserved:boolean;
};
type Item = {id:string; title:string};
type Catalog = {
  locationId:string; products:Item[]; warehouses:Item[]; warehouse:Item|null;
};
const path='/admin/settings/altegio';
const pageSize=15;

export default function Altegio(){
  const [term,setTerm]=useState('');
  const [filter,setFilter]=useState('all');
  const [published,setPublished]=useState(true);
  const [page,setPage]=useState(1);
  const [selected,select]=useState('');
  const [notice,setNotice]=useState('');
  const client=useQueryClient();
  const variants=useQuery({
    queryKey:['admin','altegio','variants'], retry:false,
    queryFn:async({signal})=>(await http.get<Variant[]>(path+'/variants',{signal})).data,
  });
  const catalog=useQuery({
    queryKey:['admin','altegio','connection'],retry:false,staleTime:300000,refetchOnWindowFocus:false,
    queryFn:async({signal})=>(await http.get<Catalog>(path,{signal,timeout:60000})).data,
  });
  const data=catalog.data;
  const ready=!!data && !catalog.isError && !catalog.isFetching && !variants.isError && !variants.isFetching;
  const index=new Map(data?.products.map(item=>[item.id,item.title]));
  const all=variants.data??[];
  const ids=new Set(all.map(v=>v.crmId));
  const scope=all.filter(v=>!published||v.published);
  const linked=scope.filter(v=>v.crmId);
  const missing=linked.filter(v=>!index.has(v.crmId!));
  const remoteOnly=filter==='remote';
  const search=term.trim().toLowerCase();
  const rows=remoteOnly
    ? (data?.products??[]).filter(item=>!ids.has(item.id)).map(item=>({key:item.id,crm:item.id,title:item.title,v:null}))
    : (filter==='missing'?missing:filter==='linked'?linked:filter==='empty'?scope.filter(v=>!v.crmId):scope)
      .map(v=>({key:v.id,crm:v.crmId,title:v.name,v}));
  const results=rows.filter(({title,crm,v})=>[title,crm,v?.sku,v?.packaging,crm&&index.get(crm)].join(' ').toLowerCase().includes(search));
  const pages=Math.max(1,Math.ceil(results.length/pageSize));
  const current=Math.min(page,pages);
  const busy=variants.isFetching||catalog.isFetching;
  function reset(){setPage(1);select('');}
  return <div className={css.form}>
    <section className={css.panel}>
      <div className={styles.bar}>
        <h2>Зв’язок зі складом</h2>
        <button className={css.button} disabled={busy} onClick={()=>{
          select(''); setNotice(''); void variants.refetch(); void catalog.refetch();
        }}>{busy?'Перевіряємо…':'Оновити дані'}</button>
      </div>
      {catalog.isError && <p role="alert">{catalog.error.message}</p>}
      {variants.isError && <p role="alert">Не вдалося отримати фасування OMEE. {variants.error.message}</p>}
      {data && !catalog.isError && <>
        <p>Філія №{data.locationId} · {data.products.length} товарів Altegio · перевірено о {new Date(catalog.dataUpdatedAt).toLocaleTimeString('uk-UA')}</p>
        {data.warehouse ? <p>Склад · <strong>{data.warehouse.title}</strong> (ID {data.warehouse.id})</p>
          : <p role="alert">{data.warehouses.length?'Перевірте ALTEGIO_STORAGE_ID. Доступні склади — '+data.warehouses.map(w=>w.title+' ('+w.id+')').join(', '):'Altegio не повернув складів.'}</p>}
      </>}
      <p className={css.muted}>Оновлення даних нічого не записує. Залишки переносяться з Altegio в OMEE лише після підтвердження для конкретного фасування.</p>
    </section>
    <section className={css.panel}>
      <div className={styles.bar}>
        <h2>Зіставлення товарів</h2>
        {!remoteOnly && <label className={css.check}><input type="checkbox" checked={published} onChange={e=>{setPublished(e.target.checked);reset();}}/> Лише опубліковані</label>}
      </div>
      <div className={styles.filters}>
        {[
          ['all','Фасування OMEE',scope.length],['linked','З ID Altegio',linked.length],
          ['empty','Без ID',scope.length-linked.length],['missing','ID не знайдено',missing.length],
          ['remote','Лише в Altegio',data?.products.filter(p=>!ids.has(p.id)).length]
        ].map(([key,label,count])=><button key={key} type="button" aria-pressed={filter===key}
          disabled={!variants.data||(!ready&&(key==='remote'||key==='missing'))}
          onClick={()=>{setFilter(String(key));reset();}}>
          {label}<strong>{!variants.data||(!ready&&(key==='remote'||key==='missing'))?'—':count}</strong>
        </button>)}
      </div>
      {remoteOnly && <p>Ці ID не прив’язані до жодного фасування OMEE, включно з прихованими.</p>}
      <label>Пошук за назвою, артикулом або ID Altegio
        <input type="search" placeholder="Введіть назву або код" value={term} onChange={e=>{setTerm(e.target.value);reset();}}/>
      </label>
      {notice && <p role="status">{notice}</p>}
      {variants.data && (ready || (filter!=='missing'&&!remoteOnly)) && <>
        <p role="status">Знайдено · {results.length}</p>
        {results.slice((current-1)*pageSize,current*pageSize).map(({key,title,crm,v})=>
          <article key={key} className={styles.item}>
            <div className={styles.bar}>
              <div>
                <strong>{title} {v?.packaging}</strong>
                {v && <p>{v.sku} · OMEE {v.stock} шт.{!v.published?' · Приховано':''}</p>}
                <p className={css.muted}>{crm?'ID '+crm:'Без ID Altegio'}{v&&crm&&ready?' · '+(index.get(crm)??'Не знайдено в Altegio'):''}</p>
              </div>
              <div className={css.actions}>
                <Link className={css.button} href={'/admin/products?sku='+encodeURIComponent(v?.sku||title)}>До товарів</Link>
                {crm && ready && !!data?.warehouse && index.has(crm) &&
                  <button className={css.button} onClick={()=>select(selected===key?'':key)} aria-expanded={selected===key}>
                    {selected===key?'Згорнути':'Перевірити залишок'}
                  </button>}
              </div>
            </div>
            {selected===key && ready && crm && <Stock id={crm} variant={v} refresh={()=> {
              setNotice('Оновлено залишок OMEE · '+title+' · '+v?.sku);
              select('');
              for(const queryKey of [['admin','altegio','variants'],['admin','products'],['admin','overview'],['catalog'],['cart-products'],['favorites']])
                void client.invalidateQueries({queryKey});
            }}/>}
          </article>)}
        {pages>1 && <div className={css.actions}>
          <button className={css.button} disabled={current<=1} onClick={()=>{setPage(current-1);select('');}}>Назад</button>
          <span>{current} / {pages}</span>
          <button className={css.button} disabled={current>=pages} onClick={()=>{setPage(current+1);select('');}}>Далі</button>
        </div>}
      </>}
    </section>
  </div>;
}

function Stock({id,variant,refresh}:{id:string;variant:Variant|null;refresh:()=>void}){
  const stock=useQuery({
    queryKey:['admin','altegio','stock',id],retry:false,refetchOnWindowFocus:false,
    queryFn:async({signal})=>(await http.get<{product:{stock:number|null}}>(path,{params:{productId:id,stockOnly:1},signal})).data.product.stock,
  });
  const sync=useMutation({
    mutationFn:async()=>http.post(path+'/'+id+'/sync',{variantId:variant?.id,expectedStock:variant?.stock,expectedRemote:stock.data}),
    onSuccess:refresh,
  });
  const amount=stock.data;
  if(stock.isFetching) return <p role="status">Отримуємо залишок…</p>;
  if(stock.isError) return <p role="alert">{stock.error.message}</p>;
  return <div className={styles.compare}>
    <p>Altegio · {amount==null?'немає даних':amount+' шт.'}</p>
    {!variant ? <p>Спочатку збережіть ID у фасуванні OMEE.</p>
      : variant.reserved ? <p>Є відкрите замовлення. Оновлення заблоковане.</p>
      : amount==null||!Number.isSafeInteger(amount)||amount<0||amount>1000000 ? <p>Потрібен цілий залишок від 0 до 1 000 000 шт.</p>
      : variant.stock===amount ? <p>Залишки збігаються.</p>
      : <button className={css.button+' '+css.primary} disabled={sync.isPending} onClick={()=>{
        if(window.confirm('Оновити залишок OMEE для '+variant.name+' · '+variant.sku+' з '+variant.stock+' до '+amount+' шт.?'))sync.mutate();
      }}>{sync.isPending?'Зберігаємо…':'Оновити OMEE · '+variant.stock+' → '+amount+' шт.'}</button>}
    {sync.isError && <p role="alert">{sync.error.message}</p>}
  </div>;
}
