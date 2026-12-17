'use client';
import {useState,type FormEvent} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import css from '../Admin.module.css';
import EditPanel from '../EditPanel';
import {getContent,saveContent,type Promo} from '@/services/contentAdmin';
const promoDefault:Promo={code:'',discount:10,isActive:true,expiresAt:null};
const localDate=(value:string)=>{const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);};

export default function PromosPage(){
 const client=useQueryClient();
 const {data,error,isPending}=useQuery({queryKey:['admin','content'],queryFn:getContent});
 const [promo,setPromo]=useState(promoDefault);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 async function perform(task:()=>Promise<unknown>,done?:()=>void){if(busy)return;setBusy(true);setMessage('');try{await task();await Promise.all([client.invalidateQueries({queryKey:['admin','content']}),client.invalidateQueries({queryKey:['catalog']})]);done?.();setMessage('Зміни збережено.');}catch(error){setMessage(error instanceof Error?error.message:'Помилка збереження.');}finally{setBusy(false);}}
 const submit=(event:FormEvent,task:()=>Promise<unknown>,done?:()=>void)=>{event.preventDefault();void perform(task,done);};
 if(isPending)return <p role="status">Завантаження промокодів…</p>;
 if(error||!data)return <p className={css.error} role="alert">{error?.message||'Немає даних.'}</p>;
 return <>{message&&<p role="status" className={css.status}>{message}</p>}
 <div className={css.grid}>
 <section className={css.panel}><h2>Промокоди</h2>
 <p className={css.muted}>Коди зберігаються у Neon. Застосування знижки в кошику буде підключено окремо.</p>
 <ul>{data.promos.map(item=><li className={css.row} key={item.id}>
 <strong>{item.code} · −{item.discount}%</strong>
 <p>{item.isActive?'Активний':'Вимкнений'}{item.expiresAt?' · До '+new Date(item.expiresAt).toLocaleString('uk-UA'):''}</p>
 <div className={css.actions}>
 <button className={css.button} disabled={busy} onClick={()=>{setPromo(item);setMessage('');}}>Редагувати</button>{item.isActive&&<button className={css.button} disabled={busy} onClick={()=>void perform(()=>saveContent('promos',{...item,isActive:false}))}>Вимкнути</button>}</div></li>)}</ul>
 </section>
 <EditPanel title={promo.id?'Редагування промокоду':'Новий промокод'} editing={Boolean(promo.id)} busy={busy} message={message} onDismiss={()=>{setPromo(promoDefault);setMessage('');}}>
 <form className={css.form} onSubmit={e=>submit(e,()=>saveContent('promos',promo),()=>setPromo(promoDefault))}>
 <fieldset disabled={busy}>
 <label>Код (латинські літери, цифри)<input required minLength={2} maxLength={60} pattern="[a-zA-Z0-9_-]+" value={promo.code} onChange={e=>setPromo({...promo,code:e.target.value})}/>
 </label>
 <label>Знижка, %<input type="number" min={0.01} max={100} step="0.01" required value={promo.discount} onChange={e=>setPromo({...promo,discount:Number(e.target.value)})}/>
 </label>
 <label>Діє до (необов’язково)<input type="datetime-local" value={promo.expiresAt?localDate(promo.expiresAt):''} onChange={e=>setPromo({...promo,expiresAt:e.target.value?new Date(e.target.value).toISOString():null})}/>
 </label>
 <label className={css.check}><input type="checkbox" checked={promo.isActive} onChange={e=>setPromo({...promo,isActive:e.target.checked})}/>Активний</label>
 <div className={css.actions}>
 <button className={css.button+' '+css.primary}>Зберегти</button>
 <button className={css.button} type="button" onClick={()=>setPromo(promoDefault)}>Очистити</button>
 </div>
 </fieldset>
 </form>
 </EditPanel>
 </div>
 </>;
}
