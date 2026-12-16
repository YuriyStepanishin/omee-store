'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchCatalogPage, fetchProduct } from '@/services/storeApi';
import css from './Admin.module.css';

function productPath(id: string) {
  return '/products/' + encodeURIComponent(id);
}

export default function BannerLinkFields({ link, onChange }: {
  link: string;
  onChange: (link: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const input = query.trim();
  useEffect(() => {
    const timeout = setTimeout(() => setSearch(input), 250);
    return () => clearTimeout(timeout);
  }, [input]);
  const list = useQuery({
    queryKey: ['admin', 'banner-product-search', search],
    queryFn: ({ signal }) => fetchCatalogPage({ page: 1, limit: 8, search }, signal),
    enabled: input.length >= 2 && search === input,
    retry: false,
  });
  const productId = /^\/products\/([a-zA-Z0-9_-]+)\/?$/.exec(link)?.[1];
  const current = useQuery({
    queryKey: ['admin', 'banner-linked-product', productId],
    queryFn: () => fetchProduct(productId!),
    enabled: Boolean(productId),
    retry: false,
  });
  return (
    <div className={css.bannerLinkFields}>
      <label>Знайти товар для банера
        <input type="search" value={query} maxLength={120} autoComplete="off"
          placeholder="Назва або артикул"
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
      </label>
      {input.length >= 2 && (
        search !== input || list.isPending ? <p role="status">Шукаю товари…</p> :
        list.isError ? <p role="alert">Не вдалося завантажити товари. Можна ввести посилання вручну.</p> :
        list.data.products.length === 0 ? <p role="status">Опублікованих товарів не знайдено.</p> :
        <ul className={css.bannerProductResults} aria-label="Знайдені товари">
          {list.data.products.map(product => (
            <li key={product.id}>
              <button type="button" className={css.button}
                onClick={() => { onChange(productPath(product.id)); setQuery(''); }}>
                {product.title}{product.sku ? ' · ' + product.sku : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label>Посилання при натисканні
        <input value={link} maxLength={2000} placeholder="/#catalog"
          onChange={event => onChange(event.target.value)} />
      </label>
      {productId && (
        <p className={css.muted}>
          {current.data ? 'Товар: ' + current.data.title :
            current.isError ? 'Не вдалося відкрити цей товар у публічному каталозі.' :
            'Посилання веде на сторінку товару.'}
        </p>
      )}
    </div>
  );
}
