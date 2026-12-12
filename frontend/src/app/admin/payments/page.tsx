'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {http} from '@/services/http';
import {openLiqPay,type Checkout} from '@/services/liqpay';
import css from '../Admin.module.css';
import styles from './Payments.module.css';

type Settings={database:boolean;encryption:boolean;origin:string;publicKey:string;enabled:boolean};
const path='/admin/payments';

export default function Payments(){
  const [settings,setSettings]=useState<Settings>();
  const [key,setKey]=useState('');
  const [live,setLive]=useState(false);
  const [canActivate,setCanActivate]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const secret=useRef<HTMLInputElement>(null);
  async function load(){
    const {data}=await http.get<Settings>(path);
    setSettings(data);
    setCanActivate(!!data.origin && window.location.origin === data.origin);
    setKey(data.publicKey);
    setLive(data.enabled);
  }
  useEffect(()=>{void load().catch(()=>setMessage('Не вдалося завантажити налаштування.'));},[]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if (live && !window.confirm('Увімкнути реальні платежі LiqPay для покупців OMEE?')) return;
    const input=event.currentTarget.elements.namedItem('secret') as HTMLInputElement;
    setBusy(true);
    setMessage('');
    try{
      await http.put(path,{publicKey:key,privateKey:input.value.trim(),enabled:live});
      input.value='';
      await load();
      setMessage('Налаштування збережено.');
    }catch(error){setMessage(error instanceof Error ? error.message : 'Не вдалося зберегти зміни.');}
    finally{setBusy(false);}
  }
  async function test(){
    const privateKey=secret.current?.value.trim();
    if ((!privateKey && key!==settings?.publicKey) || (privateKey && !privateKey.startsWith('sandbox_'))) {
      setMessage('Введіть тестовий приватний ключ sandbox_.');
      return;
    }
    setBusy(true);
    try {
      const response=await http.post<Checkout>(path+'/test',{publicKey:key,privateKey});
      if(secret.current) secret.current.value='';
      openLiqPay(response.data);
    }
    catch {setMessage('Не вдалося відкрити тестову оплату. Перевірте ключі.');}
    finally {setBusy(false);}
  }
  const sandbox=key.startsWith('sandbox_');
  const ready=settings?.database && settings.encryption;
  return <section className={styles.page}>
    <h1 className={css.title}>Оплата на сайті</h1>
    <div className={css.panel}>
      <h2>LiqPay · ПриватБанк</h2>
      {settings && <>
        <p className={styles.status}>{settings.enabled ? 'Онлайн-оплата ввімкнена' : 'Онлайн-оплата вимкнена'}</p>
        <p>Введіть ключі магазину з кабінету LiqPay. Рахунок для зарахування коштів налаштовується в LiqPay.</p>
        {!canActivate && <p>Для перевірки введіть два тестові ключі sandbox_ і натисніть «Тестова оплата 1 грн». Зберігати їх не потрібно. Реальні платежі можна ввімкнути лише на сайті магазину.</p>}
        {ready && <p>База даних підключена. Шифрування ключів налаштовано.</p>}
        {!settings.database && <p role="alert">Потрібно застосувати міграцію 017_liqpay.sql.</p>}
        {!settings.encryption && <p role="alert">Перевірте ключ шифрування LIQPAY_ENCRYPTION_KEY на сервері.</p>}
        {!settings.origin && <p>Для реальних платежів потрібна HTTPS-адреса LIQPAY_SITE_ORIGIN.</p>}
        <form className={styles.form} onSubmit={submit} autoComplete="off">
          <label>Публічний ключ (Public key)
            <input required value={key} disabled={busy} onChange={e=>{setKey(e.target.value.trim());setLive(false);}} />
          </label>
          <label>Приватний ключ (Private key)
            <input ref={secret} name="secret" type="password" autoComplete="new-password" disabled={busy || (!ready && !sandbox)}
              required={!settings.publicKey || key!==settings.publicKey}
              placeholder={settings.publicKey?'Збережено · залиште порожнім без змін':'Введіть приватний ключ'} />
          </label>
          {sandbox ? <p>Тестова форма на 1 грн без списання коштів. Для перевірки зберігати ключі не потрібно.</p> :
            <label className={styles.toggle}><input type="checkbox" checked={live}
              disabled={busy || (!live && (!ready || !canActivate || !key))}
              onChange={e=>setLive(e.target.checked)} /> Увімкнути реальні платежі для покупців</label>}
          <div className={styles.actions}>
            <button className={css.button} disabled={busy || (!ready && !settings.enabled)}>Зберегти</button>
            {sandbox &&
              <button type="button" className={css.button} disabled={busy} onClick={test}>Тестова оплата 1 грн</button>}
          </div>
        </form>
        {settings.origin && <p>Адреса для повідомлень LiqPay<br/>{settings.origin}/api/liqpay/callback</p>}
      </>}
      <p role="status">{message}</p>
    </div>
  </section>;
}
