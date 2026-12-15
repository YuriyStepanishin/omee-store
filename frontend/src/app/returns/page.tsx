import Link from 'next/link';
import { ConditionText } from '@/components/DeliveryInfo/Conditions';
import css from '@/components/shared/InfoPage.module.css';

export const metadata = { alternates: { canonical: '/returns' },  title: 'Обмін та повернення' };

export default function ReturnsPage() {
  return <main className={css.page}>
    <section className={css.delivery}>
      <h1 className={css.deliveryTitle}>Обмін та повернення</h1>
      <p><ConditionText field="returns" /></p>
      <Link href="/delivery">Умови доставки</Link>
    </section>
  </main>;
}
