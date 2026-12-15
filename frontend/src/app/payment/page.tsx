import type { Metadata } from 'next';
import { ActivePaymentMarks } from '@/components/LiqPayLogo/PaymentMarks';
import LiqPayLogo from '@/components/LiqPayLogo/LiqPayLogo';
import Link from 'next/link';
import OpenCartButton from '@/components/OpenCartButton/OpenCartButton';
import css from '@/components/shared/InfoPage.module.css';
export const metadata: Metadata = { alternates: { canonical: '/payment' },  title: 'Оплата' };
export default async function Payment({searchParams}:{searchParams:Promise<{return?:string}>}) {
  const returned = (await searchParams).return === '1';
  return (
    <main className={css.page}>
      <h1>Оплата замовлень</h1>
      {returned && <p role="status">Ви повернулися з LiqPay. Повернення на сайт не підтверджує списання коштів. Перевірте статус у розділі «Мої замовлення» або зверніться до магазину перед повторною оплатою.</p>}
      <p>Для Нової пошти доступна післяплата без авансу. При отриманні ви оплачуєте товар, доставку й комісію за переказ за тарифами перевізника.</p>
      <p>Якщо виберете переказ за реквізитами, менеджер надасть їх після оформлення замовлення.</p>
      <LiqPayLogo />
      <ActivePaymentMarks />
      <p>Якщо під час оформлення замовлення доступна онлайн-оплата, магазин перенаправить вас на захищену сторінку LiqPay. Оберіть один із запропонованих там способів оплати. Вартість доставки узгоджується окремо.</p>
      {returned && <Link href="/profile/orders">Мої замовлення</Link>}
      <OpenCartButton className={css.cartLink}>
        Оформити замовлення
      </OpenCartButton>
      <Link href="/#contacts">Уточнити деталі</Link>
    </main>
  );
}
