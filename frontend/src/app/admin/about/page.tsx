'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getStoreAbout, saveStoreAbout, type StoreAbout } from '@/services/contentAdmin';
import css from '../Admin.module.css';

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
        client.invalidateQueries({ queryKey: ['catalog', 'info'] }),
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
    save.mutate({ ...current, heading: current.heading.trim() });
  }
  return (
    <section className={css.panel}>
      <h2>Опис на головній сторінці</h2>
      <p className={css.muted}>Зміни публікуються після збереження. Контакти й банери залишаються без змін.</p>
      <form className={css.form} onSubmit={submit}>
        <fieldset disabled={save.isPending}>
          <label>Заголовок
            <input value={current.heading} minLength={2} maxLength={200} required onChange={e => {
              save.reset();
              setDraft({ ...current, heading: e.target.value });
            }} />
          </label>
          <label>Опис
            <textarea rows={9} value={current.description} maxLength={5000} onChange={e => {
              save.reset();
              setDraft({ ...current, description: e.target.value });
            }} />
          </label>
          <p className={css.muted}>Залиш порожній рядок між абзацами.</p>
          <div className={css.actions}>
            <button className={css.button + ' ' + css.primary} disabled={!draft || current.heading.trim().length < 2}>Зберегти</button>
            <Link className={css.button} href="/#about">Переглянути на сайті</Link>
          </div>
        </fieldset>
      </form>
      {save.isSuccess && <p className={css.status} role="status">Опис збережено.</p>}
      {save.isError && <p className={css.error} role="alert">{save.error.message}</p>}
    </section>
  );
}
