'use client';
import Image from 'next/image';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {http} from '@/services/http';
import {openLiqPay,type Checkout} from '@/services/liqpay';
import {PaymentMarks} from '@/components/LiqPayLogo/PaymentMarks';
import MerchantForm, {type Merchant} from './MerchantForm';
import css from '../Admin.module.css';
import styles from './Payments.module.css';

const options = {card:'Банківська картка',gpay:'Google Pay',apay:'Apple Pay'};
type Method = keyof typeof options;
const allMethods = Object.keys(options) as Method[];
type Settings={merchant?:Merchant;methods?:Method[];database:boolean;encryption:boolean;origin:string;publicKey:string;enabled:boolean};
const path='/admin/payments';

export default function Payments(){
  const [settings,setSettings]=useState<Settings>();
  const [key,setKey]=useState('');
  const [methods,setMethods]=useState<Method[]>(allMethods);
  const [live,setLive]=useState(false);
  const [canActivate,setCanActivate]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const secret=useRef<HTMLInputElement>(null);
  async function load(){
    const {data}=await http.get<Settings>(path);
    setSettings(data);
    setCanActivate(!!data.origin && window.location.origin === data.origin);
    setMethods(data.methods??allMethods);
    setKey(data.publicKey);
    setLive(data.enabled);
  }
  useEffect(()=>{void load().catch(()=>setMessage('Не вдалося завантажити налаштування.'));},[]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if (!methods.length) return setMessage('Виберіть хоча б один спосіб оплати.');
    if (settings?.enabled && !live && !window.confirm('Вимкнути онлайн-оплату для покупців?')) return;
    if (live && !window.confirm('Увімкнути реальні платежі LiqPay для покупців OMEE?')) return;
    const input=event.currentTarget.elements.namedItem('secret') as HTMLInputElement;
    setBusy(true);
    setMessage('');
    try{
      await http.put(path,{publicKey:key,privateKey:input.value.trim(),enabled:live,methods});
      input.value='';
      await load();
      setMessage('Налаштування збережено.');
    }catch(error){setMessage(error instanceof Error ? error.message : 'Не вдалося зберегти зміни.');}
    finally{setBusy(false);}
  }
  async function disable(){
    if (!window.confirm('Вимкнути онлайн-оплату для покупців?')) return;
    setBusy(true);
    try {
      await http.put(path,{enabled:false});
      if(secret.current) secret.current.value='';
      await load();
      setMessage('Оплату вимкнено.');
    } catch { setMessage('Не вдалося вимкнути оплату. Перевірте стан підключення.'); }
    finally {setBusy(false);}
  }
  async function test(){
    const privateKey=secret.current?.value.trim();
    if ((!privateKey && key!==settings?.publicKey) || (privateKey && !privateKey.startsWith('sandbox_'))) {
      setMessage('Введіть тестовий приватний ключ sandbox_.');
      return;
    }
    setBusy(true);
    try {
      const response=await http.post<Checkout>(path+'/test',{publicKey:key,privateKey,methods});
      if(secret.current) secret.current.value='';
      openLiqPay(response.data);
    }
    catch {setMessage('Не вдалося відкрити тестову оплату. Перевірте ключі.');}
    finally {setBusy(false);}
  }
  const sandbox=key.startsWith('sandbox_');
  const ready=settings?.database && settings.encryption;
  return <section className={styles.page}>
    <h1 className={css.title}>Оплата онлайн</h1>
    {!settings && !message && <p role="status">Перевіряємо підключення…</p>}
    {settings && <MerchantForm initial={settings.merchant} />}
    <div className={css.panel}>
      <h2 className={styles.provider}>
        <Image src="/payments/liqpay-symbol.svg" width={32} height={32} alt="" unoptimized />
        Підключення LiqPay · ПриватБанк
      </h2>
      {settings && <>
        <p className={styles.status}>{settings.enabled ? (ready && settings.origin ? 'Реальні платежі ввімкнено' : 'Оплата ввімкнена, але сервер не готовий') : 'Онлайн-оплата вимкнена'}</p>
        <p>Введіть ключі магазину з кабінету LiqPay. Рахунок для зарахування коштів налаштовується в LiqPay.</p>
        {!canActivate && <p>Для перевірки введіть два тестові ключі sandbox_ і натисніть «Тестова оплата 1 грн». Зберігати їх не потрібно. Реальні платежі можна ввімкнути лише на сайті магазину.</p>}
        {ready && <p>База даних підключена. Шифрування ключів налаштовано.</p>}
        {!settings.database && <p role="alert">Потрібно застосувати міграцію 017_liqpay.sql.</p>}
        {!settings.encryption && <p role="alert">Перевірте ключ шифрування LIQPAY_ENCRYPTION_KEY на сервері.</p>}
        {!settings.origin && <p>Для реальних платежів потрібна HTTPS-адреса LIQPAY_SITE_ORIGIN.</p>}
        {settings.enabled && <button className={css.button} disabled={busy} onClick={disable}>Вимкнути онлайн-оплату</button>}
        <form className={styles.form} onSubmit={submit} autoComplete="off">
          <fieldset disabled={busy}>
            <legend>Способи оплати на сторінці LiqPay</legend>
            {allMethods.map(code=><label key={code} className={styles.toggle}>
              <input type="checkbox" checked={methods.includes(code)}
                onChange={e=>setMethods(e.target.checked?[...methods,code]:methods.filter(item=>item!==code))}/>
              {options[code]}
            </label>)}
            <PaymentMarks methods={methods}/>
            {!methods.length && <p role="alert">Виберіть хоча б один спосіб оплати.</p>}
            <p>Вибір застосовується під час тесту та після збереження підключення. Доступність гаманців залежить від LiqPay, пристрою та браузера покупця. Окремі ключі Google чи Apple тут не потрібні.</p>
            {!settings.methods && <p>До першого збереження діють налаштування Checkout у LiqPay.</p>}
          </fieldset>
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
            <button className={css.button} disabled={busy || !ready || !methods.length || (!sandbox && !canActivate) || (sandbox && settings.enabled)}>Зберегти підключення</button>
            {sandbox &&
              <button type="button" className={css.button} disabled={busy || !methods.length} onClick={test}>Тестова оплата 1 грн</button>}
          </div>
        </form>
        {sandbox && settings.enabled && <p>Тест можна провести без заміни активних ключів.</p>}
        {settings.origin && <details>
          <summary>Технічні адреси · UAH</summary>
          <p>Сповіщення про платіж<br/><code>{settings.origin}/api/liqpay/callback</code></p>
          <p>Повернення покупця<br/><code>{settings.origin}/payment?return=1</code></p>
        </details>}
      </>}
      <p role="status">{message}</p>
    </div>
  </section>;
}
