'use client';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getContent, saveContent, type Banner } from '@/services/contentAdmin';
import { uploadPhoto } from '@/services/catalogAdmin';
import { http } from '@/services/http';
import css from '../Admin.module.css';
import EditPanel from '../EditPanel';
import BannerLinkFields from '../BannerLinkFields';
const empty: Banner = {
  title: '',
  imageUrl: '',
  link: '/#catalog',
  isActive: false,
};
export default function HeroAdmin() {
  const client = useQueryClient();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['admin', 'content'],
    queryFn: getContent,
  });
  const [form, setForm] = useState<Banner>(empty);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  async function perform(task: () => Promise<unknown>, done?: () => void) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      await task();
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin', 'content'] }),
        client.invalidateQueries({ queryKey: ['catalog'] }),
      ]);
      done?.();
      setMessage('Зміни збережено.');
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof Error ? e.message : 'Не вдалося зберегти.');
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.imageUrl || form.link.length > 2000) {
      setFailed(true);
      setMessage(!form.imageUrl ? 'Завантажте фото банера.' : 'Набір фільтрів задовгий. Виберіть менше фільтрів.');
      return;
    }
    await perform(
      () => saveContent('banners', form),
      () => { setForm(empty); setOpen(false); }
    );
  }
  async function upload(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      if (file.size > 5 * 1024 * 1024)
        throw Error('Максимальний розмір фото — 5 МБ.');
      const imageUrl = await uploadPhoto(file);
      setForm(v => ({ ...v, imageUrl }));
      setMessage('Фото завантажено. Збережіть банер.');
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof Error ? e.message : 'Помилка завантаження.');
    } finally {
      setBusy(false);
    }
  }
  if (isPending) return <p role="status">Завантаження банерів…</p>;
  if (error || !data)
    return (
      <div role="alert">
        <p>{error?.message || 'Немає даних.'}</p>
        <button className={css.button} onClick={() => void refetch()}>
          Спробувати ще
        </button>
      </div>
    );
  return (
    <>
      {!open && message && (
        <p
          role={failed ? 'alert' : 'status'}
          className={css.status + (failed ? ' ' + css.error : '')}
        >
          {message}
        </p>
      )}
      <div className={css.productListLayout}>
        <section className={css.panel}>
          <div className={css.productListHeading}>
            <h2>Банери ({data.banners.length})</h2>
            <button className={css.button + ' ' + css.primary} type="button" disabled={busy}
              onClick={() => { setForm(empty); setMessage(''); setFailed(false); setOpen(true); }}>
              Додати банер
            </button>
          </div>
          {!data.banners.length && <p>Банерів ще немає. Додайте перший.</p>}
          <ul>
            {data.banners.map(b => (
              <li className={css.row} key={b.id}>
                <img
                  className={css.bannerPreview}
                  src={b.imageUrl}
                  alt={b.title}
                />
                <strong>{b.title}</strong>
                <p>{b.isActive ? 'Опублікований' : 'Прихований'}</p>
                <div className={css.actions}>
                  <button
                    className={css.button}
                    disabled={busy}
                    onClick={() => {
                      setForm(b);
                      setMessage('');
                      setFailed(false);
                      setOpen(true);
                    }}
                  >
                    Редагувати
                  </button>
                  <button
                    className={css.button}
                    disabled={busy}
                    onClick={() =>
                      void perform(
                        () =>
                          saveContent('banners', {
                            ...b,
                            isActive: !b.isActive,
                          }),
                        () => {
                          if (form.id === b.id)
                            setForm({ ...b, isActive: !b.isActive });
                        }
                      )
                    }
                  >
                    {b.isActive ? 'Приховати' : 'Опублікувати'}
                  </button>

                </div>
              </li>
            ))}
          </ul>
        </section>
        <EditPanel
          title={form.id ? 'Редагувати банер' : 'Додати банер'}
          editing={open}
          modalOnly
          busy={busy}
          message={message}
          failed={failed}
          onDismiss={() => { setOpen(false); setForm(empty); setMessage(''); }}
        >
          <form className={css.form} onSubmit={submit}>
            <fieldset disabled={busy}>
              <label>
                Назва банера
                <input
                  required
                  minLength={2}
                  maxLength={200}
                  value={form.title}
                  onChange={e => setForm({ ...form, title: e.target.value })}
                />
              </label>
              <label>
                Завантажити банер · 1942 × 809 px
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-describedby="hero-upload-hint"
                  onChange={e => {
                    void upload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <span id="hero-upload-hint" className={css.muted}>
                  Рекомендовано 1942 × 809 px. JPEG, PNG або WebP, до 5 МБ.
                  Важливий текст і зображення розміщуйте з відступом від країв.
                </span>
              </label>
              {form.imageUrl && (
                <img
                  className={css.bannerPreview}
                  src={form.imageUrl}
                  alt="Попередній перегляд банера"
                />
              )}
              <BannerLinkFields key={form.id ?? 'new'} link={form.link}
                onChange={link => setForm(current => ({ ...current, link }))} />
              <label className={css.check}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={e =>
                    setForm({ ...form, isActive: e.target.checked })
                  }
                />
                Показувати на головній
              </label>
              <div className={css.actions}>
                <button className={css.button + ' ' + css.primary}>
                  {busy ? 'Збереження…' : 'Зберегти банер'}
                </button>
                {form.id && <button type="button" className={css.button + " " + css.danger}
                  onClick={() => {
                    if (!window.confirm('Видалити банер «' + form.title + '»?')) return;
                    void perform(() => http.delete('/admin/content/banners/' + form.id), () => {
                      setForm(empty); setOpen(false);
                    });
                  }}>
                  Видалити банер
                </button>}
              </div>
            </fieldset>
          </form>
        </EditPanel>
      </div>
    </>
  );
}
