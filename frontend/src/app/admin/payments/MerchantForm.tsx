'use client';

import { useState, type FormEvent } from 'react';
import { http } from '@/services/http';
import css from '../Admin.module.css';
import styles from './Payments.module.css';

const sections = [
  ['Магазин і контакти', [
    ['tradeName','Назва магазину',120], ['site','Сайт для перевірки',220,'url'],
    ['email','Пошта підтримки',150,'email'], ['phone','Телефон підтримки',30,'tel'],
    ['accountEmail','Пошта реєстрації в LiqPay',150,'email'], ['contact','Контактна особа',120],
  ]],
  ['Продавець і рахунок у гривні', [
    ['legalName','ПІБ ФОП або повна назва компанії',200], ['taxId','Код платника',10],
    ['address','Адреса реєстрації продавця з індексом',300],
    ['iban','IBAN продавця · UA і 27 цифр',40], ['bank','Назва банку',120],
  ]],
  ['Вид діяльності', [
    ['activity','Що продає магазин',250], ['kved','Основний КВЕД · XX.XX',5],
    ['mcc','MCC з кабінету LiqPay · 4 цифри',4],
  ]],
] as const;

const steps = [
  ['emailVerified','Пошту компанії підтверджено'],
  ['channelVerified','Сайт додано й погоджено як канал продажу'],
  ['accountVerified','Рахунок для зарахувань підтверджено'],
  ['documentsReady','Запитані банком документи подано або їх не вимагають'],
  ['activated','LiqPay підтвердив активацію компанії'],
] as const;

export type Merchant = Record<string, string | boolean>;
const defaults: Merchant = {
  entity:'fop', tradeName:'OMEE Store', site:'https://omee-store.com.ua',
  email:'omee.store.km@gmail.com', phone:'+380967580206',
  activity:'Роздрібна торгівля косметикою для догляду за волоссям і тілом',
};

export default function MerchantForm({ initial }: { initial?: Merchant }) {
  const [data,setData] = useState(initial ?? defaults);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  function change(name:string,value:string|boolean) {
    setData(prev=>({...prev,[name]:value}));
    setMessage('Є незбережені зміни');
  }
  async function save(event:FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response=await http.put<Merchant>('/admin/payments/merchant',data);
      setData(response.data);
      setMessage('Реквізити збережено в OMEE. Заявку до банку не надсилали.');
    } catch(error) {
      setMessage(error instanceof Error ? error.message : 'Не вдалося зберегти реквізити.');
    } finally {setBusy(false);}
  }
  const fields=sections.flatMap(([,group])=>group.map(([name])=>name));
  const filled=fields.filter(name=>String(data[name]??'').trim()).length;
  return <section className={css.panel}>
    <h2>Реквізити для бухгалтера</h2>
    <p>Це внутрішня анкета для адміністраторів. Можна зберегти частково. Дані не публікуються та не змінюють рахунок у банку.</p>
    <form className={styles.form} autoComplete="off" onSubmit={save}>
      {sections.map(([title,group],index)=><fieldset key={title} disabled={busy}>
        <legend>{title}</legend>
        <div className={styles.grid}>
          {index===1 && <label>Тип продавця
            <select value={String(data.entity)} onChange={e=>change('entity',e.target.value)}>
              <option value="fop">ФОП</option><option value="company">Юридична особа</option>
            </select>
          </label>}
          {group.map(([name,label,max,type])=>{
            const tax=name==='taxId';
            const digits=data.entity==='fop'?10:8;
            return <label key={name} className={name==='address'||name==='activity'?styles.wide:undefined}>
              {tax?(digits===10?'РНОКПП · 10 цифр':'ЄДРПОУ · 8 цифр'):label}
              <input type={type??'text'} name={name} maxLength={tax?digits:max}
                inputMode={tax||name==='mcc'?'numeric':undefined}
                value={String(data[name]??'')} onChange={e=>change(name,e.target.value)}/>
            </label>;
          })}
        </div>
      </fieldset>)}
      <fieldset disabled={busy}>
        <legend>Перевірка в LiqPay · {steps.filter(([key])=>data[key]).length} з {steps.length}</legend>
        <p>Відмічайте кроки вручну після перевірки в <a href="https://www.liqpay.ua/" target="_blank" rel="noreferrer">кабінеті LiqPay</a>. Документи завантажуйте лише там.</p>
        {steps.map(([key,label])=><label key={key} className={styles.toggle}>
          <input type="checkbox" checked={data[key]===true} onChange={e=>change(key,e.target.checked)}/>{label}
        </label>)}
      </fieldset>
      <div className={styles.actions}>
        <button className={css.button} disabled={busy}>{busy?'Збереження…':'Зберегти реквізити'}</button>
        <span>Заповнено {filled} з {fields.length} полів</span>
      </div>
      <div role="status">{message}</div>
    </form>
  </section>;
}
