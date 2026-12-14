import type { Offer } from '@/services/offer-data.js';
import styles from './Offer.module.css';

export default function OfferDocument({offer}:{offer:Offer}) {
  const sections=offer.terms.split(/\n(?=\d+\.\s)/);
  return <article className={styles.document}>
    <header>
      <span>OMEE STORE · УМОВИ ПОКУПКИ</span>
      <h1>Договір публічної оферти</h1>
      {offer.publishedAt && <time dateTime={offer.publishedAt}>Редакція від {new Date(offer.publishedAt).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv',dateStyle:'long',timeStyle:'short'})}</time>}
    </header>
    <section>
      <h2>Продавець</h2>
      <p><strong>{offer.legalName}</strong></p>
      <p>{offer.taxId.length===8?'ЄДРПОУ':'РНОКПП'} {offer.taxId}</p>
      <p>{offer.address}</p>
      <p><a href={'tel:'+offer.phone.replace(/[^+\d]/g,'')}>{offer.phone}</a> · <a href={'mailto:'+offer.email}>{offer.email}</a></p>
    </section>
    {sections.map((section,index)=>{
      const [first,...lines]=section.trim().split('\n');
      return <section key={index} id={'section-'+(index+1)}>
        {/^\d+\.\s/.test(first)?<h2>{first}</h2>:<p>{first}</p>}
        {lines.filter(Boolean).map((line,i)=><p key={i}>{line}</p>)}
      </section>;
    })}
  </article>;
}
