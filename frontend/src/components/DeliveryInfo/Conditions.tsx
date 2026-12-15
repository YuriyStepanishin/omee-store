'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchStoreInfo } from '@/services/storeApi';

export const initialConditions = {
  delivery: 'Оберіть населений пункт і пункт отримання з довідника, якщо він доступний, або введіть адресу вручну. Для кур’єра вкажіть вулицю, будинок і, за наявності, квартиру. Вартість і термін доставки уточнимо під час підтвердження замовлення.',
  pickup: 'Замовлення можна забрати у студії за адресою: м. Хмельницький, вул. Зарічанська,13 (IQ центр), офіс 210.',
  returns: 'Для обміну або повернення напишіть на omee.store.km@gmail.com та вкажіть номер замовлення.',
};

export function ConditionText({ field }: { field: keyof typeof initialConditions }) {
  const { data, isError } = useQuery({
    queryKey: ['catalog', 'info'],
    queryFn: fetchStoreInfo,
  });
  if (!data) return <>{isError ? 'Не вдалося завантажити умови.' : 'Завантаження…'}</>;
  const value = (data.info?.conditions ?? initialConditions)[field];
  return <span style={{whiteSpace:'pre-line',overflowWrap:'anywhere'}}>
    {value.split(/([\w.+-]+@[\w.-]+\.\w+)/g).map((part,i) =>
      i % 2 ? <a key={i} href={'mailto:' + part}>{part}</a> : part)}
  </span>;
}
