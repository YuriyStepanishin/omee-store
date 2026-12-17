import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import css from '@/components/shared/InfoPage.module.css';

export const metadata: Metadata = {
  alternates: { canonical: '/delivery' },
  robots: { index: false },
  title: 'Статус оплати',
};

export default async function Payment({ searchParams }: {
  searchParams: Promise<{ return?: string }>;
}) {
  if ((await searchParams).return !== '1') redirect('/delivery#payment');

  return (
    <main className={css.page}>
      <h1>Статус оплати</h1>
      <p role="status">Ви повернулися з LiqPay. Повернення на сайт не підтверджує списання коштів. Перевірте статус у розділі «Мої замовлення» або зверніться до магазину перед повторною оплатою.</p>
      <Link href="/profile/orders">Мої замовлення</Link>
      <Link href="/delivery#payment">Умови оплати</Link>
      <Link href="/#contacts">Звернутися до магазину</Link>
    </main>
  );
}
