'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { http } from '@/services/http';
import { initialConditions } from '@/components/DeliveryInfo/Conditions';
import doc from '../../offer/Offer.module.css';
import css from '../Admin.module.css';
import styles from '../payments/Payments.module.css';

const path = '/admin/content/conditions';
const fields = [
  ['delivery', 'Умови доставки'],
  ['pickup', 'Адреса та умови самовивозу'],
  ['returns', 'Обмін та повернення'],
] as const;
type Conditions = typeof initialConditions;

export default function ConditionsEditor() {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Conditions>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Завантаження…');

  useEffect(() => {
    let active = true;
    http.get<{draft: Conditions | null; current: Conditions | null}>(path).then(({data}) => {
      if (!active) return;
      setDraft(data.draft ?? initialConditions);
      setMessage(data.draft && fields.some(([key]) =>
        data.draft?.[key] !== (data.current ?? initialConditions)[key])
        ? 'Є неопублікована чернетка.' : '');
    }).catch(() => {
      if (active) setMessage('Не вдалося завантажити умови. Оновіть сторінку.');
    });
    return () => { active = false; };
  }, []);

  async function save(publish: boolean) {
    if (!draft || busy) return;
    if (publish && !window.confirm('Опублікувати всі три розділи на сайті?')) return;
    setBusy(true);
    try {
      const { data } = await http.put<Conditions>(path, { ...draft, publish });
      setDraft(data);
      if (publish) await client.invalidateQueries({ queryKey: ['catalog', 'info'] });
      setMessage(publish ? 'Умови опубліковано.' : 'Чернетку збережено. Умови на сайті не змінилися.');
    } catch {
      setMessage('Не вдалося зберегти умови. Спробуйте ще раз.');
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.page}>
    <h1 className={css.title}>Доставка та повернення</h1>
    <div className={styles.actions}>
      <Link href="/delivery" target="_blank">Доставка ↗</Link>
      <Link href="/returns" target="_blank">Повернення ↗</Link>
    </div>
    {draft && <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      void save(true);
    }}>
      {fields.map(([key, label]) => <label key={key}>{label}
        <textarea className={doc.editor} rows={key === 'pickup' ? 3 : 7}
          maxLength={8000} required disabled={busy} value={draft[key]}
          onChange={event => {
            setDraft({ ...draft, [key]: event.target.value });
            setMessage('Є незбережені зміни.');
          }} />
      </label>)}
      <details>
        <summary>Попередній перегляд</summary>
        {fields.map(([key, label]) => <div key={key}>
          <h2>{label}</h2>
          <p style={{whiteSpace:'pre-line', overflowWrap:'anywhere'}}>{draft[key]}</p>
        </div>)}
      </details>
      <div className={styles.actions}>
        <button className={css.button} type="button" disabled={busy}
          onClick={() => void save(false)}>Зберегти чернетку</button>
        <button className={css.button} disabled={busy || fields.some(([key]) => !draft[key].trim())}>
          Опублікувати
        </button>
      </div>
    </form>}
    <p role="status">{message}</p>
  </section>;
}
