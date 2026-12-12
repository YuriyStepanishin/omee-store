'use client';

import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {http} from '@/services/http';
import type {OrderDetail} from '@/services/admin';
import DirectoryCombobox, {type DirectoryOption} from '@/components/DeliveryFields/DirectoryCombobox';
import css from '../Admin.module.css';

type Sender={sender:string;contact:string;name:string;person:string;phone:string};
type Quote={price:number;declared:number;codAmount?:number};

export default function NovaShipment({order,dirty,onCreated}:{
  order:OrderDetail;dirty:boolean;onCreated:()=>Promise<void>;
}){
  const [opened,setOpened]=useState(false);
  if(order.npState==='pending')return <p role="alert">Запит ТТН уже надіслано. Оновіть замовлення та звірте результат у кабінеті Нової пошти.</p>;
  if(order.trackingNumber)return order.npCost?<p>Доставка за ТТН — {order.npCost} грн</p>:null;
  if(!['NEW','PACKED','PROCESSING','PAID'].includes(order.status))return null;
  if(!order.cityRef||!order.pointRef)return <p>Для цієї адреси оформіть ТТН у кабінеті Нової пошти й внесіть номер нижче.</p>;
  return <details onToggle={e=>{if(e.currentTarget.open)setOpened(true);}}>
    <summary>Нова пошта · Вартість доставки та ТТН</summary>
    {opened && <ParcelForm order={order} dirty={dirty} onCreated={onCreated}/>}
  </details>;
}

function ParcelForm({order,dirty,onCreated}:{order:OrderDetail;dirty:boolean;onCreated:()=>Promise<void>}){
  const cod=order.paymentMethod==='on_receipt' && order.paymentStatus==='UNCONFIRMED';
  const canIssue=order.paymentStatus==='PAID'||(cod && ['PROCESSING','PACKED'].includes(order.status));
  const url='/admin/orders/'+order.id+'/nova';
  const [cityText,setCityText]=useState('Хмельницький');
  const [city,setCity]=useState<DirectoryOption|null>(null);
  const [pointText,setPointText]=useState('');
  const [point,setPoint]=useState<DirectoryOption|null>(null);
  const [quote,setQuote]=useState<Quote>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [issued,setIssued]=useState('');
  const account=useQuery({queryKey:['admin','nova',order.id],retry:false,
    queryFn:async()=>(await http.get<{ready:boolean;senders:Sender[]}>(url+'/senders')).data});
  const cities=useQuery({queryKey:['delivery-cities','nova_poshta',cityText],enabled:!city&&cityText.trim().length>=2,
    queryFn:async({signal})=>(await http.get<DirectoryOption[]>('/delivery/cities',{signal,params:{carrier:'nova_poshta',q:cityText}})).data});
  const offices=useQuery({queryKey:['delivery-points','nova_poshta','branch',city?.id,''],enabled:!!city,
    queryFn:async({signal})=>(await http.get<DirectoryOption[]>('/delivery/points',{signal,params:{carrier:'nova_poshta',type:'branch',cityRef:city?.id}})).data});
  const choices=account.data?.senders??[];
  const term=pointText.trim().toLowerCase();
  const options=(offices.data??[]).filter(p=>point||p.label.toLowerCase().includes(term));
  function reset(){setPoint(null);setPointText('');setQuote(undefined);}
  if(issued)return <p role="status">Створено ТТН №{issued}. Оновіть замовлення.</p>;
  return <form className={css.form} onChange={()=>setQuote(undefined)} onSubmit={async e=>{
    e.preventDefault();
    if(!city||!point||dirty||busy)return;
    const values=new FormData(e.currentTarget);
    const payload={city:city.id,point:point.id,version:order.updatedAt,payer:values.get('payer'),
      weight:Number(values.get('weight')),length:Number(values.get('length')),
      width:Number(values.get('width')),height:Number(values.get('height'))};
    const issue=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='issue';
    const sender=choices[Number(values.get('sender'))];
    if(issue && (!quote||!sender||!window.confirm(
      'Створити реальну ТТН Нової пошти '+(quote.codAmount ? 'з післяплатою '+quote.codAmount+' грн? Комісію за переказ сплачує отримувач.' : 'без післяплати?')+
      ' Отримувач: '+values.get('last')+' '+values.get('first')+
      '. Доставка: '+quote.price+' грн. Платник: '+(payload.payer==='Sender'?'відправник':'отримувач')+
      '. Дані отримувача буде передано Новій пошті.')))return;
    setBusy(true);setMessage('');
    try{
      if(!issue){
        setQuote((await http.post<Quote>(url+'/quote',payload,{timeout:35000})).data);
      }else{
        const response=await http.post<{tracking:string}>(url+'/issue',{...payload,price:quote?.price,
          confirm:true,codAmount:quote?.codAmount,sender:sender.sender,contact:sender.contact,first:values.get('first'),
          last:values.get('last'),middle:values.get('middle')||undefined},{timeout:75000});
        setIssued(response.data.tracking);
        await onCreated();
      }
    }catch(error){
      setMessage((error instanceof Error?error.message:'Помилка запиту.')+(issue?' Перед повтором звірте ТТН у Новій пошті й оновіть замовлення.':''));
    }finally{setBusy(false);}
  }}>
    <fieldset className={css.orderSection} disabled={busy||dirty}>
      <legend>Одне місце · відправлення з відділення</legend>
      <p>Отримання — {order.city}, {order.address}</p>
      <DirectoryCombobox label="Місто відправлення" value={cityText} placeholder="Назва міста" maxLength={120}
        selected={city} options={city?[city]:cities.data??[]} onChange={v=>{setCityText(v);setCity(null);reset();}}
        onSelect={v=>{setCity(v);setCityText(v.label);reset();}}/>
      {city && <DirectoryCombobox label="Відділення відправника" value={pointText} placeholder="Номер або вулиця" maxLength={300}
        selected={point} options={options} onChange={v=>{setPointText(v);setPoint(null);setQuote(undefined);}}
        onSelect={v=>{setPoint(v);setPointText(v.label);setQuote(undefined);}}/>}
      {(cities.isError||offices.isError)&&<p role="alert">Не вдалося отримати довідник Нової пошти.</p>}
      <label>Платник доставки готівкою<select name="payer"><option value="Recipient">Отримувач</option><option value="Sender">Відправник</option></select></label>
      <label>Вага з упаковкою, кг<input name="weight" type="number" step="0.001" min="0.001" max="30" required/></label>
      {Object.entries({length:'Довжина',width:'Ширина',height:'Висота'}).map(([key,label])=>
        <label key={key}>{label}, см<input name={key} type="number" min="1" max="120" required/></label>)}
      <button className={css.button} type="submit" formNoValidate={!!quote} disabled={!point}>Розрахувати доставку</button>
    </fieldset>
    {dirty && <p>Спочатку збережіть зміни замовлення.</p>}
    {quote && <p role="status">Орієнтовна доставка — {quote.price} грн. Оголошена вартість — {quote.declared} грн.</p>}
    {account.isError && <p>Перевірте налаштування відправника Нової пошти.</p>}
    {account.data && !account.data.ready && <p>Для створення ТТН потрібна міграція 018. Розрахунок доступний.</p>}
    {quote?.codAmount && <p>Післяплата — {quote.codAmount} грн. Комісію за грошовий переказ сплачує отримувач окремо.</p>}
    {!canIssue && <p>{cod ? 'Для створення ТТН переведіть замовлення в статус «В обробці» або «Зібрано» та збережіть.' : 'Для цього способу оплати спочатку підтвердьте надходження коштів.'}</p>}
    {account.data?.ready && !choices.length && <p>У Новій пошті немає контактів відправника.</p>}
    {quote && canIssue && account.data?.ready && choices.length>0 &&
      <fieldset className={css.orderSection} disabled={busy||dirty} onChange={e=>e.stopPropagation()}>
        <legend>ТТН {quote.codAmount ? 'з післяплатою' : 'без післяплати'} · відправлення сьогодні</legend>
        <label>Відправник<select name="sender">{choices.map((s,i)=><option key={s.contact} value={i}>{s.name} · {s.person} · {s.phone}</option>)}</select></label>
        <p>Отримувач — {order.customerName} · {order.customerPhone}</p>
        <label>Прізвище<input name="last" required maxLength={60}/></label>
        <label>Ім’я<input name="first" required maxLength={60}/></label>
        <label>По батькові, якщо є<input name="middle" maxLength={60}/></label>
        <button type="submit" value="issue" className={css.button}>Створити ТТН</button>
      </fieldset>}
    {busy && <p role="status">Очікуємо відповідь Нової пошти…</p>}
    {message && <p role="alert">{message}</p>}
  </form>;
}
