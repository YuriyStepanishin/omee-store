import type { Metadata } from 'next';
import Link from 'next/link';
import DeliveryInfo from '@/components/DeliveryInfo/DeliveryInfo';
import { OnlinePaymentLogos } from '@/components/LiqPayLogo/PaymentMarks';
import OpenCartButton from '@/components/OpenCartButton/OpenCartButton';
import css from '@/components/shared/InfoPage.module.css';

export const metadata: Metadata = {
  alternates: { canonical: '/delivery' },
  title: 'Доставка й оплата',
};

export default function Delivery() {
  return (
    <main className={css.page}>
      <h1>Доставка й оплата</h1>
      <DeliveryInfo />
      <section id="payment" className={css.paymentInfo} aria-labelledby="payment-heading">
        <h2 id="payment-heading">Як оплатити замовлення</h2>
        <p><strong>Післяплата.</strong> Доступна для Нової пошти. При отриманні ви сплачуєте вартість товарів, доставку та комісію за переказ за тарифами перевізника.</p>
        <p><strong>Оплата онлайн.</strong> Оберіть її у кошику, щоб перейти на захищену сторінку LiqPay. Доступні способи, зокрема картка, Apple Pay і Google Pay, залежать від пристрою та налаштувань оплати.</p>
        <OnlinePaymentLogos walletsOnly />
      </section>
      <OpenCartButton className={css.cartLink}>До кошика</OpenCartButton>
      <Link href="/returns">Обмін і повернення</Link>
    </main>
  );
}
