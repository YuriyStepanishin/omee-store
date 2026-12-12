import type { Metadata } from 'next';
import Link from 'next/link';
import OpenCartButton from '@/components/OpenCartButton/OpenCartButton';
import css from '@/components/shared/InfoPage.module.css';
export const metadata: Metadata = { title: 'Оплата' };
export default async function Payment({searchParams}:{searchParams:Promise<{return?:string}>}) {
  const returned = (await searchParams).return === '1';
  return (
    <main className={css.page}>
      <h1>Оплата замовлень</h1>
      {returned && <p role="status">Ви повернулися з LiqPay. Повернення на сайт не підтверджує списання коштів. Перевірте статус у розділі «Мої замовлення» або зверніться до магазину перед повторною оплатою.</p>}
      <p>Для Нової пошти доступна післяплата без авансу. При отриманні ви оплачуєте товар, доставку й комісію за переказ за тарифами перевізника.</p>
      <p>Якщо виберете переказ за реквізитами, менеджер надасть їх після оформлення замовлення.</p>
      <p>Якщо доступна онлайн-оплата, введіть дані картки на захищеній сторінці LiqPay. Вартість доставки узгоджується окремо.</p>
      {returned && <Link href="/profile/orders">Мої замовлення</Link>}
      <OpenCartButton className={css.cartLink}>
        Оформити замовлення
      </OpenCartButton>
      <Link href="/#contacts">Уточнити деталі</Link>
    </main>
  );
}
