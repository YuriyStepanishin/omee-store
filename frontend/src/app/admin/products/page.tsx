'use client';
import { CareFilters, careKey } from '@/components/CareFilters';
import Link from 'next/link';
import ProductPhoto from '@/components/ProductPhoto/ProductPhoto';
import ReactPaginate from 'react-paginate';
import { useDesktop } from '@/hooks/useDesktop';
import paging from '@/components/ProductResults/ProductResults.module.css';
import { useEffect, useState, type FormEvent } from 'react';
import {
  useQuery,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  getCategories,
  getBrands,
  getProduct,
  getProducts,
  saveProduct,
  deleteProduct,
  setProductPublication,
  uploadPhoto,
  type AdminProduct,
  type ProductPublicationStatus,
} from '@/services/catalogAdmin';
import css from '../Admin.module.css';
import EditPanel from '../EditPanel';
import VariantFields, {
  units,
  VariantExtraFields,
  variantForm,
} from './VariantFields';
import ProductBadgeEditor from './ProductBadgeEditor';
import { CATEGORY_SECTIONS } from '@/constants/categorySections';
import { MAX_PRODUCT_BADGES, hasPromotionBadge, togglePromotionBadge } from '@/utils/productPromotion';
import type { ProductBadge } from '@/types/store';
import { PRODUCT_LINES, type ProductLine } from '@/constants/productLines';

import { createSlug } from '@/utils/createSlug';

const defaults = {
  categoryId: '',
  brandId: '',
  audience: '' as ProductLine | '',
  name: '',
  slug: '',
  description: '',
  variants: [variantForm('primary')],
  isActive: false,
  coverImage: null as string | null,
  images: [] as string[],
  care: '',
  badges: [] as ProductBadge[],
  characteristics: [] as Array<{ name: string; value: string }>,
};

const managedCharacteristics = new Set([careKey,
  'brand', 'brandId', 'Бренд', 'Brand', 'group', 'Група', 'Лінійка', 'audience',
]);

function editableCharacteristics(product: AdminProduct) {
  return Object.entries(product.characteristics).filter(
    ([name, value]) =>
      typeof value === 'string' &&
      !name.startsWith('source') &&
      !managedCharacteristics.has(name)
  );
}

export default function Products() {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const sku = new URLSearchParams(window.location.search).get('sku');
    if (sku) { setSearch(sku); setQ(sku); }
  }, []);
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [status, setStatus] = useState<ProductPublicationStatus | ''>('');
  const { data: categories = [], error: categoryError } = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: getCategories,
  });
  const { data: brands = [], error: brandError } = useQuery({
    queryKey: ['admin', 'brands'],
    queryFn: getBrands,
  });
  const desktop = useDesktop();
  const filters = {
    q,
    category: category || undefined,
    brand: brand || undefined,
    status: status || undefined,
  };
  const paged = useQuery({
    queryKey: ['admin', 'products', page, filters],
    queryFn: () => getProducts({ page, ...filters }),
    enabled: desktop,
  });
  const more = useInfiniteQuery({
    queryKey: ['admin', 'products', 'more', filters],
    queryFn: ({ pageParam }) => getProducts({ page: pageParam, ...filters }),
    initialPageParam: 1,
    getNextPageParam: last =>
      last.page * last.limit < last.total ? last.page + 1 : undefined,
    enabled: !desktop,
  });
  const data = desktop
    ? paged.data
    : more.data
      ? {
          ...more.data.pages[0],
          items: more.data.pages.flatMap(part => part.items),
        }
      : undefined;
  const isPending = desktop ? paged.isPending : more.isPending;
  const error = desktop ? paged.error : more.error;
  const [form, setForm] = useState(defaults);
  const [creating, setCreating] = useState(false);
  const [id, setId] = useState<string>();
  const [publicationMode, setPublicationMode] = useState<'publish' | 'hide' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['admin', 'products'] }),
      client.invalidateQueries({ queryKey: ['admin', 'altegio', 'variants'] }),
      client.invalidateQueries({ queryKey: ['admin', 'overview'] }),
      client.invalidateQueries({ queryKey: ['catalog'] }),
      client.invalidateQueries({ queryKey: ['favorites'] }),
      client.invalidateQueries({ queryKey: ['cart-products'] }),
    ]);
  }
  function edit(product: AdminProduct) {
    setMessage('');
    setSaveError('');
    setPublicationMode(null);
    setCreating(false);
    setId(product.id);
    setForm({
      categoryId:
        product.categorySlug?.startsWith('import-') ||
        product.categorySlug?.startsWith('brand-')
          ? ''
          : product.categoryId,
      brandId:
        product.brandId ||
        brands.find(
          brand =>
            brand.name.toLocaleLowerCase('uk-UA') ===
            (product.brand || '').toLocaleLowerCase('uk-UA')
        )?.id ||
        '',
      name: product.name,
      audience: product.audience ?? '',
      slug: product.slug,
      description: product.description,
      variants: product.variants?.length
        ? [...product.variants]
            .sort(
              (a, b) =>
                Number(b.sourceProductId === product.id) -
                Number(a.sourceProductId === product.id)
            )
            .map(v => variantForm(v.id, v))
        : [
            {
              ...variantForm('primary'),
              images: product.images,
              price: String(product.price),
              oldPrice: product.oldPrice?.toString() ?? '',
              stock: String(product.stock),
              sku: product.sku,
            },
          ],
      isActive: product.isActive,
      coverImage: product.coverImage ?? null,
      images: product.sharedImages ?? [],
      characteristics: editableCharacteristics(product).map(([name, value]) => ({ name, value })),
      care: String(product.characteristics[careKey] || ''),
      badges: product.badges || [],
    });
    setMessage('');
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    setSaveError('');
    try {
      const rows = form.characteristics.filter(
        row => row.name.trim() || row.value.trim()
      );
      if (rows.some(row => !row.name.trim() || !row.value.trim()))
        throw Error('Заповніть назву та значення кожної характеристики.');
      if (new Set(rows.map(row => row.name.trim())).size !== rows.length)
        throw Error('Назви характеристик не повинні повторюватися.');
      if (rows.some(({ name }) => managedCharacteristics.has(name.trim()) || name.trim().startsWith('source')))
        throw Error('Оберіть іншу назву характеристики. Бренд, група й лінійка заповнюються окремо.');
      const characteristics = Object.fromEntries(
        rows.map(row => [row.name.trim(), row.value.trim()])
      );
      if (form.care) characteristics[careKey] = form.care;
      const { care, characteristics: ignored, ...input } = form;
      const variants = form.variants.map((row, index) => ({
        id: row.id,
        images: row.images,
        altegioProductId: row.altegioProductId.trim() || null,
        volume: row.volume === '' ? null : Number(row.volume),
        unit: row.unit || null,
        price: Number(row.price),
        oldPrice: row.oldPrice === '' ? null : Number(row.oldPrice),
        stock: Number(row.stock),
        sku:
          row.id || (id && index === 0)
            ? row.sku.trim()
            : row.sku.trim() || `OMEE-${crypto.randomUUID()}`,
        isActive: row.isActive,
      }));
      const { price, oldPrice, stock, sku } = variants[0];
      await saveProduct(
        {
          ...input,
          audience: form.audience || undefined,
          slug: id ? form.slug : createSlug(form.name, 'tovar', 160),
          variants,
          price,
          oldPrice,
          stock,
          sku,
          images: variants[0].images,
          sharedImages: form.images.map(url => url.trim()).filter(Boolean),
          characteristics,
        },
        id
      );
      if (id) {
        try {
          const saved = await getProduct(id);
          const entries = editableCharacteristics(saved);
          if (
            String(saved.characteristics[careKey] || '') !== care ||
            saved.name !== form.name.trim() ||
            entries.length !== rows.length ||
            entries.some(([name, value]) => characteristics[name] !== value)
          ) {
            setSaveError('Повторне читання з бази показало іншу назву або характеристики. Введені дані залишилися у формі.');
          } else {
            setId(undefined);
            setForm(defaults);
            setPublicationMode(null);
            setMessage('Зміни збережено. Дані товару оновлено з бази.');
          }
        } catch {
          setSaveError('Зміни збережено. Не вдалося повторно завантажити товар для перевірки.');
        }
        await refresh();
        return;
      }
      await refresh();
      setForm(defaults);
      setCreating(false);
      setMessage('Товар збережено як чернетку. Для публікації відкрийте редагування товару й натисніть «Опублікувати на сайті».');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Не вдалося зберегти товар.');
    } finally {
      setBusy(false);
    }
  }
  function stepBackIfLast(productId: string) {
    if (
      desktop &&
      page > 1 &&
      data?.items.length === 1 &&
      data.items[0].id === productId
    ) {
      setPage(page - 1);
    }
  }

  async function remove() {
    if (
      busy ||
      !id ||
      !window.confirm(
        'Видалити товар «' +
          form.name +
          '» з бази даних назавжди? Відновити його через адмінпанель буде неможливо.'
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      await deleteProduct(id);
      setId(undefined);
      setForm(defaults);
      stepBackIfLast(id);
      await refresh();
      setMessage('Товар видалено з бази даних.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Не вдалося видалити товар.'
      );
    } finally {
      setBusy(false);
    }
  }
  const savedVariants = form.variants.filter(row => row.id);
  const publishable = savedVariants.some(row => row.volume) ? savedVariants.filter(row => row.volume) : savedVariants;
  const choices = publishable.filter(row => publicationMode === 'hide' ? row.isActive : !form.isActive || !row.isActive);
  async function togglePublication(isActive: boolean, variantId: string) {
    if (busy || !id) return;

    setBusy(true);
    setMessage('');
    try {
      const {data} = await setProductPublication(id, isActive, variantId);
      setForm(current => ({ ...current, isActive: data.isActive, variants: current.variants.map(row =>
        row.id ? {...row, isActive: data.activeIds.includes(row.id)} : row) }));
      setPublicationMode(null);
      if (status) stepBackIfLast(id);
      await refresh();
      setMessage(
        isActive ? 'Опубліковано на сайті.' : 'Знято з сайту.'
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Не вдалося змінити публікацію.'
      );
    } finally {
      setBusy(false);
    }
  }
  function movePhoto(url: string, from: string, to: string) {
    setForm(current => {
      if (from === to) return current;
      const previous = current.coverImage;
      const owned = current.variants.some(v => previous && v.images.includes(previous));
      const assigningCover = to === 'cover';
      const variants = current.variants.map(v => {
        let images = v.images;
        if (assigningCover && v.key === from) images = [url, ...images.filter(x => x !== url)];
        if (!assigningCover && v.key === from) images = images.filter(x => x !== url);
        if (v.key === to) images = url === previous ? [url, ...images.filter(x => x !== url)] : [...new Set([...images, url])];
        return {...v, images};
      });
      let shared = current.images.filter(x => from !== 'shared' || x !== url);
      if (to === 'shared') shared.push(url);
      if (assigningCover && previous && previous !== url && !owned) shared.push(previous);
      const coverImage = assigningCover ? url : url === previous && (to === 'remove' || to === 'shared') ? null : previous;
      return {...current, coverImage, images: [...new Set(shared)], variants};
    });
  }
  async function photo(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 5 * 1024 * 1024)
        throw Error('Максимальний розмір фото — 5 МБ.');
      const url = await uploadPhoto(file);
      setForm(current => ({
        ...current,
        coverImage: current.coverImage ?? url,
        images: current.coverImage ? [...current.images.filter(Boolean), url] : current.images,
      }));
      setMessage('Фото завантажено. Збережіть товар.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Помилка фото.');
    } finally {
      setBusy(false);
    }
  }
  const categorySection = categories.find(c => c.id === form.categoryId)?.section;
  return (
    <>
      {message && !id && (
        <p role="status" className={css.status}>
          {message}
        </p>
      )}
      {(error || categoryError || brandError) && (
        <p className={css.error} role="alert">
          {(error || categoryError || brandError)?.message}
        </p>
      )}
      <div className={desktop ? css.productListLayout : css.grid}>
        <section className={css.panel}>
          <div className={css.productListHeading}>
            <h2>Товари ({data?.total || 0})</h2>
          </div>
          <form
            className={`${css.toolbar} ${css.productFilters}`}
            onSubmit={e => {
              e.preventDefault();
              setPage(1);
              setQ(search);
            }}
          >
            <input
              type="search"
              aria-label="Пошук товарів"
              placeholder="Назва або артикул"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <select
              aria-label="Фільтр категорії"
              value={category}
              onChange={e => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Усі категорії</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Фільтр бренду"
              value={brand}
              onChange={e => {
                setBrand(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Усі бренди</option>
              {brands.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Фільтр статусу публікації"
              value={status}
              onChange={e => {
                setStatus(e.target.value as ProductPublicationStatus | '');
                setPage(1);
              }}
            >
              <option value="">Усі статуси</option>
              <option value="published">Опубліковано</option>
              <option value="unpublished">Не опубліковано</option>
            </select>
            <div className={css.productFilterActions}>
              <button type="submit" className={css.button}>Знайти</button>
              {desktop && <button type="button" className={css.button} disabled={busy} onClick={() => {
                setForm(defaults);
                setMessage('');
                setSaveError('');
                setCreating(true);
              }}>Додати товар</button>}
            </div>
          </form>
          {isPending && <p>Завантаження…</p>}
          {data && !data.items.length && (
            <p>
              {q || category || brand || status
                ? 'За вибраними фільтрами товарів немає.'
                : 'Товарів немає. Створіть перший товар у формі.'}
            </p>
          )}
          <ul className={css.list}>
            {data?.items.map(product => (
              <li className={css.row} key={product.id}>
                <ProductPhoto
                  className={css.productThumb}
                  image={product.coverImage || product.images[0] || product.sharedImages?.[0] || ''}
                  images={product.images}
                  alt={product.name}
                />
                <strong>{product.name}</strong>
                <p>
                  Лінійка:{' '}
                  {PRODUCT_LINES.find(item => item.id === product.audience)
                    ?.label ?? '—'}
                </p>
                <p>
                  {product.sku} · {product.categoryName}
                  {product.brand && <> · {product.brand}</>}
                </p>
                <p>
                  {product.variants && product.variants.length > 1
                    ? `Фасувань: ${product.variants.length}`
                    : `${product.price.toFixed(2)} грн`}
                </p>
                <div className={css.actions}>
                  <button
                    className={css.button}
                    disabled={busy}
                    onClick={() => edit(product)}
                  >
                    Редагувати
                  </button>
                  <span
                    className={css.productPublicationStatus}
                    data-published={product.isActive}
                  >
                    {product.isActive ? '● Опубліковано' : '○ Не опубліковано'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className={paging.controls}>
            {desktop && data && data.total > 20 && (
              <nav aria-label="Сторінки товарів адмінпанелі">
                <ReactPaginate
                  pageCount={Math.ceil(data.total / 20)}
                  forcePage={Math.min(
                    page - 1,
                    Math.max(0, Math.ceil(data.total / 20) - 1)
                  )}
                  onPageChange={({ selected }: { selected: number }) =>
                    setPage(selected + 1)
                  }
                  disableInitialCallback
                  pageRangeDisplayed={3}
                  marginPagesDisplayed={1}
                  previousLabel="← Назад"
                  nextLabel="Далі →"
                  breakLabel="…"
                  ariaLabelBuilder={(number: number) => 'Сторінка ' + number}
                  containerClassName={paging.pages}
                  activeClassName={paging.active}
                  disabledClassName={paging.disabled}
                  renderOnZeroPageCount={null}
                />
              </nav>
            )}
            {!desktop && more.hasNextPage && (
              <button
                type="button"
                className={paging.more}
                disabled={busy || more.isFetchingNextPage}
                onClick={() => void more.fetchNextPage()}
              >
                {more.isFetchingNextPage
                  ? 'Завантаження…'
                  : 'Показати ще ' +
                    Math.min(
                      20,
                      (data?.total || 0) - (data?.items.length || 0)
                    )}
              </button>
            )}
            {data && (
              <p className={paging.count}>
                Показано {data.items.length} із {data.total}
              </p>
            )}
          </div>
        </section>
        {(!desktop || id || creating) && <EditPanel
          desktopModal={desktop}
          title={id ? 'Редагування товару' : 'Новий товар'}
          editing={Boolean(id) || creating}
          busy={busy}
          onDismiss={() => {
            setCreating(false);
            setId(undefined);
            setForm(defaults);
            setMessage('');
            setSaveError('');
          }}
        >
          {!categories.length && (
            <p>
              Спочатку <Link href="/admin/categories">створіть категорію</Link>.
            </p>
          )}
          <form
            key={id ?? 'new'}
            className={css.form}
            onSubmit={submit}
            onInvalidCapture={event => {
              const control = event.currentTarget.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
                'input:invalid, select:invalid, textarea:invalid'
              );
              const label = control?.labels?.[0]?.firstChild?.textContent?.trim();
              setMessage('');
              setSaveError(label ? `Перевірте поле «${label}».` : 'Перевірте поле, яке виділив браузер.');
            }}
          >
            <fieldset disabled={busy || !categories.length}>
              <label>
                Категорія
                <select
                  required
                  value={form.categoryId}
                  onChange={e =>
                    setForm({ ...form, categoryId: e.target.value })
                  }
                >
                  <option value="">Оберіть категорію</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.isActive ? '' : ' (прихована)'}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Бренд
                <select
                  required
                  value={form.brandId}
                  onChange={e => setForm({ ...form, brandId: e.target.value })}
                >
                  <option value="">Оберіть бренд</option>
                  {brands.map(brand => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                      {brand.isActive ? '' : ' (прихований)'}
                    </option>
                  ))}
                </select>
              </label>
              {categorySection && <p className={css.muted}>Розділ на вітрині: {CATEGORY_SECTIONS.find(section => section.id === categorySection)?.label}. Категорія має пріоритет над лінійкою товару.</p>}
              <label>
                Лінійка
                <select
                  value={form.audience}
                  disabled={!!categorySection}
                  onChange={e =>
                    setForm({
                      ...form,
                      audience: e.target.value as ProductLine | '',
                    })
                  }
                >
                  <option value="" disabled={Boolean(id)}>
                    Автоматично за категорією
                  </option>
                  {PRODUCT_LINES.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Назва
                <input
                  required
                  minLength={2}
                  maxLength={240}
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <section className={css.packGallery} aria-label="Фото товару">
                <div className={css.packGalleryHead}><h3>Фото товару</h3>
                  <label className={css.packUpload}>＋ Додати фото
                    <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
                      onChange={e => { void photo(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                </div>
                <div className={css.productPhotosGrid}>
                  {[...(form.coverImage && !form.variants.some(v => v.images.includes(form.coverImage!)) ? [{url: form.coverImage, role: 'cover'}] : []),
                    ...form.images.filter(Boolean).map(url => ({url, role: 'shared'})),
                    ...form.variants.flatMap(v => v.images.map(url => ({url, role: v.key})))
                  ].map(({url, role}, i) => <div className={css.productPhotoTile} key={role + url + i}>
                    <img src={url} alt={'Фото товару ' + (i + 1)} />
                    <select aria-label={'Призначення фото ' + (i + 1)} value={url === form.coverImage ? 'cover' : role} onChange={e => movePhoto(url, role, e.target.value)}>
                      <option value="cover">{url === form.coverImage && form.variants.some(v => v.key === role) ? 'Основне · ' + (form.variants.find(v => v.key === role)?.volume || 'фасування') + ' ' + (units.find(([key]) => key === form.variants.find(v => v.key === role)?.unit)?.[1] ?? '') : 'Основне фото'}</option>
                      <option value="shared">Загальне фото</option>
                      {form.variants.map((v, j) => <option key={v.key} value={v.key}>
                        {v.volume ? v.volume + ' ' + (units.find(([key]) => key === v.unit)?.[1] ?? '') : 'Фасування ' + (j + 1)}
                      </option>)}
                      <option value="remove">Прибрати фото</option>
                    </select>
                  </div>)}
                </div>
              </section>
              <VariantFields key={'variants:' + (id ?? 'new')} busy={busy} onStock={(key, crmId, stock) => setForm(current => ({
                ...current, variants: current.variants.map(v => v.key === key && v.altegioProductId.trim() === crmId ? {...v, stock: String(stock)} : v)
              }))}
                variants={form.variants}
                editing={Boolean(id)}
                onChange={variants => setForm({ ...form, variants })}
              />
              <label>
                Опис
                <textarea
                  maxLength={12000}
                  value={form.description}
                  onChange={e =>
                    setForm({ ...form, description: e.target.value })
                  }
                />
              </label>
              <label className={css.check}>
                <input type="checkbox" checked={hasPromotionBadge(form.badges)}
                  disabled={!hasPromotionBadge(form.badges) && form.badges.length >= MAX_PRODUCT_BADGES}
                  onChange={event => {
                    const tagged = event.currentTarget.checked;
                    setForm(current => ({ ...current, badges: togglePromotionBadge(current.badges, tagged) }));
                  }} />
                Акція
              </label>
              <p className={css.muted}>
                {form.badges.length >= MAX_PRODUCT_BADGES && !hasPromotionBadge(form.badges)
                  ? 'Щоб додати тег «Акція», спочатку приберіть один із чотирьох бейджів.'
                  : 'Тег додає товар до «Акцій», але не змінює ціну.'}
              </p>
              <details
                key={'extras:' + (id ?? 'new')}
                className={css.productExtras}
                onInvalidCapture={e => {
                  e.currentTarget.open = true;
                }}
              >
                <summary>Додатково</summary>
                <div className={css.productExtraFields}>
                  <VariantExtraFields
                    variants={form.variants}
                    editing={Boolean(id)}
                    onChange={variants => setForm({ ...form, variants })}
                  />
                  <div style={{gridColumn:'1 / -1',minWidth:0}}><p style={{fontFamily:'var(--font-display)',fontSize:'1.1rem'}}>Фільтри каталогу</p>
                    <CareFilters category={categories.find(c=>c.id===form.categoryId)?.name || ''}
                      value={form.care} onChange={care=>setForm({...form,care})}/>
                  </div>
                  <ProductBadgeEditor
                    value={form.badges}
                    onChange={badges => setForm({ ...form, badges })}
                  />
                  <div>
                    <p>Характеристики</p>
                    {form.characteristics.map((row, index) => (
                      <div className={css.toolbar} key={index}>
                        <input
                          aria-label={'Назва характеристики ' + (index + 1)}
                          placeholder="Наприклад, тип волосся"
                          maxLength={80}
                          value={row.name}
                          onChange={e =>
                            setForm({
                              ...form,
                              characteristics: form.characteristics.map(
                                (item, i) =>
                                  i === index
                                    ? { ...item, name: e.target.value }
                                    : item
                              ),
                            })
                          }
                        />
                        <input
                          aria-label={'Значення характеристики ' + (index + 1)}
                          placeholder="Наприклад, сухе"
                          maxLength={500}
                          value={row.value}
                          onChange={e =>
                            setForm({
                              ...form,
                              characteristics: form.characteristics.map(
                                (item, i) =>
                                  i === index
                                    ? { ...item, value: e.target.value }
                                    : item
                              ),
                            })
                          }
                        />
                        <button
                          type="button"
                          className={css.button}
                          onClick={() =>
                            setForm({
                              ...form,
                              characteristics: form.characteristics.filter(
                                (_, i) => i !== index
                              ),
                            })
                          }
                        >
                          Прибрати
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      className={css.button}
                      disabled={form.characteristics.length >= 30}
                      onClick={() =>
                        setForm({
                          ...form,
                          characteristics: [
                            ...form.characteristics,
                            { name: '', value: '' },
                          ],
                        })
                      }
                    >
                      Додати характеристику
                    </button>
                  </div>
                  <label>
                    Фото — до 8 HTTPS-посилань, кожне з нового рядка
                    <textarea
                      value={form.images.join('\n')}
                      onChange={e =>
                        setForm({ ...form, images: e.target.value.split('\n') })
                      }
                    />
                  </label>
                </div>
              </details>
              <div className={css.actions}>
                <button className={css.button + ' ' + css.primary} style={{borderRadius:24,minHeight:46,paddingInline:24,background:'var(--color-primary)',color:'var(--color-on-primary)'}}>
                  {busy ? 'Збереження…' : id ? 'Зберегти зміни' : 'Зберегти'}
                </button>
                {id && (
                  <button
                    className={css.button}
                    type="button"
                    onClick={() => {
                      setId(undefined);
                      setForm(defaults);
                      setMessage('');
                      setSaveError('');
                    }}
                  >
                    Скасувати
                  </button>
                )}
              </div>
            </fieldset>
            {saveError && <p className={css.error} role="alert">{saveError}</p>}
            {message && id && <p className={css.status} role="status">{message}</p>}
          </form>
          {id && (
            <div
              className={css.publishBox + ' ' + css.productPublicationActions}
            >
              <p>{form.isActive ? 'Опубліковано' : 'Не опубліковано'}</p>
              <div className={css.actions}>
                {publicationMode ? <>
                  <strong>{publicationMode === 'hide' ? 'Яке фасування зняти?' : 'Яке фасування опублікувати?'}</strong>
                  {choices.map(row => <button key={row.id} type="button" className={css.button} disabled={busy}
                    onClick={() => void togglePublication(publicationMode === 'publish', row.id!)}>
                    {row.volume ? row.volume + ' ' + (units.find(([key]) => key === row.unit)?.[1] ?? '') : 'Стандартне фасування'}
                  </button>)}
                  {choices.length > 1 && <button type="button" className={css.button} disabled={busy}
                    onClick={() => void togglePublication(publicationMode === 'publish', 'all')}>Усі фасування</button>}
                  <button type="button" className={css.button} disabled={busy} onClick={() => setPublicationMode(null)}>Скасувати</button>
                </> : <>
                  {form.isActive && <button type="button" className={css.button} disabled={busy}
                    onClick={() => publishable.length ? setPublicationMode('hide') : void togglePublication(false,'all')}>Зняти з сайту</button>}
                  {(!form.isActive || publishable.some(row => !row.isActive)) && <button type="button" className={css.button} disabled={busy}
                    onClick={() => publishable.length ? setPublicationMode('publish') : void togglePublication(true,'all')}>Опублікувати на сайті</button>}
                </>}
                <button
                  type="button"
                  className={css.button + ' ' + css.danger}
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Видалити з Бази Даних
                </button>
              </div>
            </div>
          )}
        </EditPanel>}
      </div>
    </>
  );
}
