'use client';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCategories,
  getBrands, saveBrand, archiveBrand,
  saveCategory,
  archiveCategory,
  uploadPhoto,
  type Category,
} from '@/services/catalogAdmin';
import css from '../Admin.module.css';
import EditPanel from '../EditPanel';
import { createSlug } from '@/utils/createSlug';
import { CATEGORY_SECTIONS, type CategorySection } from '@/constants/categorySections';
const empty = { name: '', slug: '', image: '', isActive: true, section: null as CategorySection | null };
export default function CatalogDictionary({kind='categories'}:{kind?:'categories'|'brands'}) {
  const isBrand = kind === 'brands';
  const title = isBrand ? 'Бренди' : 'Категорії';
  const client = useQueryClient();
  const {
    data: categories = [],
    isPending,
    error,
  } = useQuery({ queryKey: ['admin', kind], queryFn: isBrand ? getBrands : getCategories });
  const [form, setForm] = useState(empty);
  const [id, setId] = useState<string>();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['admin', kind] }),
      client.invalidateQueries({ queryKey: ['admin', 'products'] }),
      client.invalidateQueries({ queryKey: ['admin', 'overview'] }),
      client.invalidateQueries({ queryKey: ['catalog'] }),
    ]);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(''); setFailed(false);
    try {
      const { section, ...input } = form;
      const name = input.name.trim();
      const fields = { ...input, name, slug: input.slug || createSlug(name, isBrand ? 'brand' : 'category', 160) };
      if (isBrand) await saveBrand(fields, id);
      else await saveCategory({ ...fields, section }, id);
      await refresh();
      setForm(empty);
      setId(undefined);
      setOpen(false);
      setMessage(isBrand ? 'Бренд збережено.' : 'Категорію збережено.');
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof Error ? error.message : 'Помилка збереження.'
      );
    } finally {
      setBusy(false);
    }
  }
  function edit(category: Category) {
    setId(category.id);
    setForm({
      name: category.name,
      slug: category.slug,
      image: category.image || '',
      isActive: category.isActive,
      section: category.section ?? null,
    });
    setMessage(''); setFailed(false); setOpen(true);
  }
  async function hide(category: Category) {
    setBusy(true); setFailed(false);
    try {
      await (isBrand ? archiveBrand : archiveCategory)(category.id);
      await refresh();
      if (id === category.id) {
        setId(undefined);
        setForm(empty);
      }
      setMessage(
        isBrand ? 'Бренд приховано у довіднику. Збережені товари залишаються доступними для редагування.' : 'Категорію приховано разом із її товарами у вітрині. Відновити її можна через редагування.'
      );
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : 'Помилка.');
    } finally {
      setBusy(false);
    }
  }
  async function photo(file?: File) {
    if (!file || busy) return;
    setBusy(true); setFailed(false);
    try {
      const image = await uploadPhoto(file);
      setForm(current => ({ ...current, image }));
      setMessage('Фото завантажено. Збережіть зміни.');
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof Error ? error.message : 'Не вдалося завантажити фото.'
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {!open && message && (
        <p className={failed ? css.error : css.status} role={failed ? "alert" : "status"}>
          {message}
        </p>
      )}
      {error && (
        <p className={css.error} role="alert">
          {error.message}
        </p>
      )}
      <div className={css.productListLayout}>
        <section className={css.panel}>
          <div className={css.productListHeading}>
            <h2>{title} ({categories.length})</h2>
            <button className={css.button + ' ' + css.primary} type="button" disabled={busy || isPending || Boolean(error)}
              onClick={() => { setForm(empty); setId(undefined); setFailed(false); setMessage(''); setOpen(true); }}>
              {isBrand ? 'Додати бренд' : 'Додати категорію'}
            </button>
          </div>
          {isPending && <p>Завантаження…</p>}
          {!isPending && !categories.length && (
            <p>{isBrand ? 'Брендів ще немає.' : 'Додайте категорію: наприклад, Шампуні або Маски для волосся.'}</p>
          )}
          <ul className={css.list}>
            {categories.map(category => (
              <li key={category.id} className={css.row}>
                <strong>{category.name}</strong>
                <p>
                  {category.isActive ? 'Активно' : 'Приховано'}
                  {!isBrand && <> · {CATEGORY_SECTIONS.find(section => section.id === category.section)?.label ?? 'Автоматично за товарами'}</>}
                </p>
                <div className={css.actions}>
                  <button
                    className={css.button}
                    disabled={busy}
                    onClick={() => edit(category)}
                  >
                    Редагувати
                  </button>
                  {category.isActive && (
                    <button
                      className={css.button}
                      disabled={busy}
                      onClick={() => void hide(category)}
                    >
                      Приховати
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
        <EditPanel
          title={isBrand ? (id ? 'Редагування бренду' : 'Новий бренд') : (id ? 'Редагування категорії' : 'Нова категорія')}
          editing={open}
          modalOnly
          failed={failed}
          busy={busy}
          message={message}
          onDismiss={() => { setOpen(false); setId(undefined); setForm(empty); setMessage(''); }}
        >
          <form className={css.form} onSubmit={submit}>
            <fieldset disabled={busy}>
              <label>
                Назва
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                />
              </label>
              {!isBrand && <label>
                Розділ каталогу
                <select value={form.section ?? ''} onChange={e =>
                  setForm({ ...form, section: (e.target.value || null) as CategorySection | null })
                }>
                  <option value="">Автоматично за товарами</option>
                  {CATEGORY_SECTIONS.map(section =>
                    <option key={section.id} value={section.id}>{section.label}</option>
                  )}
                </select>
              </label>}
              <label>
                Завантажити фото
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={e => {
                    void photo(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {form.image && (
                <div className={css.photos}>
                  <img src={form.image} alt={isBrand ? "Фото бренду" : "Фото категорії"} />
                </div>
              )}
              <label className={css.check}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={e =>
                    setForm({ ...form, isActive: e.target.checked })
                  }
                />
                {isBrand ? 'Активний у довіднику' : 'Активна у магазині'}
              </label>
              <div className={css.actions}>
                <button className={css.button + ' ' + css.primary}>
                  {busy ? 'Збереження…' : 'Зберегти'}
                </button>
              </div>
            </fieldset>
          </form>
        </EditPanel>
      </div>
    </>
  );
}
