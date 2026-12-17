import Link from 'next/link';
import {notFound} from 'next/navigation';
import {publishedOffer} from '@/services/offer-data.js';
import OfferDocument from './OfferDocument';
import styles from './Offer.module.css';

export const dynamic='force-dynamic';
export const metadata={ alternates: { canonical: '/offer' }, title:'Договір публічної оферти · OMEE Store'};

export default async function OfferPage({searchParams}:{searchParams:Promise<{version?:string}>}){
  const {version}=await searchParams;
  const offer=await publishedOffer(version);
  if(!offer) notFound();
  return <main className={styles.page}>
    <Link href="/#catalog">← До каталогу</Link>
    <OfferDocument offer={offer}/>
    <nav aria-label="Інформація для покупців">
      <Link href="/delivery">Доставка й оплата</Link>
      <Link href="/returns">Обмін і повернення</Link>
      <Link href="/#contacts">Контакти</Link>
    </nav>
  </main>;
}
