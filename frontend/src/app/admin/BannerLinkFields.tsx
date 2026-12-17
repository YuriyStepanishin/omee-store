'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchCatalogFacets } from '@/services/storeApi';
import {
  catalogLineOptions, catalogSelectionLink, emptyCatalogSelection,
  readCatalogSelection, type CatalogSelection,
} from '@/utils/catalogSelection';
import css from './Admin.module.css';

export default function BannerLinkFields({link,onChange}: {
  link: string;
  onChange: (link: string) => void;
}) {
  const facets = useQuery({ queryKey: ['catalog','facets'], queryFn: fetchCatalogFacets, staleTime: 300_000 });
  const parsed = readCatalogSelection(link);
  const current = parsed ?? emptyCatalogSelection;
  const categories = current.line === 'hair' || current.line === 'body'
    ? facets.data?.categoriesByLine?.[current.line] ?? facets.data?.categories ?? []
    : facets.data?.categories ?? [];
  const available = (values: string[], selected: string) =>
    selected !== 'all' && !values.includes(selected) ? [selected,...values] : values;
  const update = (patch: Partial<CatalogSelection>) => onChange(catalogSelectionLink({...current,...patch,sort:emptyCatalogSelection.sort}));

  return <div className={css.bannerLinkFields}>
    <h3>Фільтри каталогу для банера</h3>
    <p className={css.muted}>Після натискання на банер покупець побачить цю добірку.</p>
    {link && !parsed && <p className={css.muted}>Поточне посилання збережеться, доки не виберете фільтри або весь каталог.</p>}
    <label>Розділ
      <select value={current.line} onChange={e => update({line:e.target.value as CatalogSelection['line'],category:'all'})}>
        <option value="all">Усі розділи</option>
        {catalogLineOptions.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </label>
    <label>Категорія
      <select value={current.category} onChange={e => update({category:e.target.value})}>
        <option value="all">Усі категорії</option>
        {available(categories,current.category).map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
    <label>Бренд
      <select value={current.brand} onChange={e => update({brand:e.target.value})}>
        <option value="all">Усі бренди</option>
        {available(facets.data?.brands ?? [],current.brand).map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
    {facets.isPending && <p role="status">Завантаження категорій і брендів…</p>}
    {facets.isError && <div role="alert">Не вдалося завантажити категорії й бренди. <button className={css.button} type="button" onClick={() => void facets.refetch()}>Повторити</button></div>}
    <div className={css.actions}>
      <button className={css.button} type="button" onClick={() => onChange('/#catalog')}>Весь каталог</button>
      <a className={css.button} href={catalogSelectionLink(current)} target="_blank" rel="noopener">Переглянути добірку ↗</a>
    </div>
  </div>;
}
