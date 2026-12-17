'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getStoreAbout, saveStoreAbout, type StoreAbout } from '@/services/contentAdmin';
import css from '../Admin.module.css';

const contactFields = [
  { key: 'phone', label: 'Телефон', type: 'tel', max: 50 },
  { key: 'email', label: 'Email', type: 'email', max: 254 },
  { key: 'instagram', label: 'Instagram (HTTPS-посилання)', type: 'url', max: 2000 },
  { key: 'address', label: 'Адреса', type: 'text', max: 300 },
] as const;

const aboutKey = ['admin', 'about'] as const;

export default function AboutPage() {
  const client = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({ queryKey: aboutKey, queryFn: getStoreAbout });
  const [draft, setDraft] = useState<StoreAbout | null>(null);
  const save = useMutation({
    mutationFn: saveStoreAbout,
    onSuccess: async (_result, saved) => {
      client.setQueryData(aboutKey, saved);
      setDraft(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['catalog'] }),
        client.invalidateQueries({ queryKey: ['admin', 'content'] }),
      ]);
    },
  });
  if (isPending) return <p role="status">Завантаження опису магазину…</p>;
  if (!data) return (
    <div role="alert">
      <p>{error?.message || 'Не вдалося завантажити опис.'}</p>
      <button className={css.button} onClick={() => void refetch()}>Спробувати ще</button>
    </div>
  );

  const current = draft ?? data;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || save.isPending || current.heading.trim().length < 2) return;
    save.mutate({
      ...current,
      heading: current.heading.trim(),
      points: current.points.map(point => point.trim()).filter(Boolean),
      phone: current.phone.trim(),
      email: current.email.trim(),
      instagram: current.instagram.trim(),
      address: current.address.trim(),
    });
  }
  function update<K extends keyof StoreAbout>(key: K, value: StoreAbout[K]) {
    save.reset();
    setDraft({ ...current, [key]: value });
  }
  return (
    <section className={css.panel}>
      <h2>Опис на головній сторінці</h2>
      <p className={css.muted}>Тут можна змінити опис, контакти й оголошення магазину.</p>
      <form className={css.form} onSubmit={submit}>
        <fieldset disabled={save.isPending}>
          <label>Заголовок
            <input value={current.heading} minLength={2} maxLength={200} required onChange={e => update('heading', e.target.value)} />
          </label>
          <label>Опис
            <textarea rows={9} value={current.description} maxLength={5000} onChange={e => update('description', e.target.value)} />
          </label>
          <p className={css.muted}>Залиш порожній рядок між абзацами.</p>
          <label>Переваги (кожна з нового рядка)
            <textarea rows={3} value={current.points.join('\n')}
              onChange={e => update('points', e.target.value.split('\n'))} />
          </label>
          <h3 id="contacts">Контакти</h3>
          {contactFields.map(field => (
            <label key={field.key}>{field.label}
              <input type={field.type} maxLength={field.max} value={current[field.key]}
                onChange={e => update(field.key, e.target.value)} />
            </label>
          ))}
          <label>Оголошення на сайті
            <textarea rows={2} maxLength={500} value={current.announcement}
              onChange={e => update('announcement', e.target.value)} />
          </label>
          <div className={css.actions}>
            <button className={css.button + ' ' + css.primary} disabled={!draft || current.heading.trim().length < 2}>Зберегти</button>
            <Link className={css.button} href="/#about">Переглянути на сайті</Link>
          </div>
        </fieldset>
      </form>
      {save.isSuccess && <p className={css.status} role="status">Інформацію про магазин збережено.</p>}
      {save.isError && <p className={css.error} role="alert">{save.error.message}</p>}
    </section>
  );
}
