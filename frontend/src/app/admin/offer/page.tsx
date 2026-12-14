'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useQueryClient} from '@tanstack/react-query';
import {http} from '@/services/http';
import type {Offer} from '@/services/offer-data.js';
import OfferDocument from '../../offer/OfferDocument';
import doc from '../../offer/Offer.module.css';
import css from '../Admin.module.css';
import styles from '../payments/Payments.module.css';

const path='/admin/payments/offer';
const fields=[
  ['legalName','Повна назва продавця або ФОП і ПІБ',200],
  ['taxId','РНОКПП або ЄДРПОУ',10],
  ['address','Адреса продавця',300],
  ['email','Електронна пошта',150],
  ['phone','Телефон',30],
] as const;

export default function OfferEditor(){
  const [draft,setDraft]=useState<Offer>();
  const [current,setCurrent]=useState<Offer|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const client=useQueryClient();
  useEffect(()=>{
    http.get<{draft:Offer;current:Offer|null}>(path).then(({data})=>{
      setDraft(data.draft);setCurrent(data.current);
    }).catch(()=>setMessage('Не вдалося завантажити договір.'));
  },[]);
  function change(key:keyof Offer,value:string){
    if (!draft) return;
    setDraft({...draft,[key]:value,publishedAt:undefined,version:undefined});
    setMessage('Є незбережені зміни');
  }
  async function save(publish:boolean){
    if(!draft || busy) return;
    if(publish && !window.confirm('Опублікувати договір з адресою, кодом продавця та контактами для всіх відвідувачів?'))return;
    setBusy(true);
    try {
      const {data}=await http.put<Offer>(path,{...draft,publish});
      setDraft(data);
      if(publish){
        setCurrent(data);
        await client.invalidateQueries({queryKey:['catalog','info']});
      }
      setMessage(publish?'Договір опубліковано.':'Чернетку збережено.');
    } catch(error){setMessage(error instanceof Error?error.message:'Не вдалося зберегти договір.');}
    finally {setBusy(false);}
  }
  return <section className={styles.page}>
    <h1 className={css.title}>Договір оферти</h1>
    {current && <Link href="/offer" target="_blank" prefetch={false}>Відкрити чинну редакцію ↗</Link>}
    {draft && <form className={styles.form} onSubmit={e=>{e.preventDefault();void save(true);}}>
      <fieldset disabled={busy}>
        <legend>Публічні реквізити продавця</legend>
        <div className={styles.grid}>
          {fields.map(([key,label,max])=><label key={key} className={key==='address'?styles.wide:undefined}>
            {label}
            <input required type={key==='email'?'email':key==='phone'?'tel':'text'} maxLength={max}
              value={draft[key]} onChange={e=>change(key,e.target.value)}/>
          </label>)}
        </div>
      </fieldset>
      <label>Текст договору
        <textarea className={doc.editor} rows={16} maxLength={20000} required disabled={busy}
          value={draft.terms} onChange={e=>change('terms',e.target.value)}/>
      </label>
      <details><summary>Попередній перегляд</summary><OfferDocument offer={draft}/></details>
      <div className={styles.actions}>
        <button type="button" className={css.button} disabled={busy} onClick={()=>void save(false)}>Зберегти чернетку</button>
        <button className={css.button} disabled={busy}>Опублікувати</button>
      </div>
    </form>}
    <p role="status">{message || (!draft?'Завантаження…':'')}</p>
  </section>;
}
