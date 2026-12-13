'use client';
import HeroCarousel from '@/components/HeroCarousel/HeroCarousel';
import DeliveryInfo from '@/components/DeliveryInfo/DeliveryInfo';
import Reviews from '@/components/Reviews/Reviews';
import MediaGrid from '@/components/MediaPreview/MediaGrid';
import ProductResults from '@/components/ProductResults/ProductResults';
import ProductCard, {
  canAddProduct,
} from '@/components/ProductCard/ProductCard';
import {
  availableVariants,
  withPackaging,
} from '@/components/ProductCard/productPackaging';
import ProductModal from '@/components/ProductModal/ProductModal';
import Link from 'next/link';
import { BRAND } from '@/constants/brand';
import { PRODUCT_LINES } from '@/constants/productLines';

import { memo, useCallback, useMemo, useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  fetchStoreBanners,
  fetchStoreInfo,
  fetchStoreJournal,
  fetchCatalogPage,
  fetchCatalogFacets,
  fetchProduct,
  type CatalogPageResponse,
} from '@/services/storeApi';
import { useCartStore } from '@/store/cart';
import { useDesktop } from '@/hooks/useDesktop';
import { catalogPageSize } from '@/utils/pagination';
import Pagination, { ArticleGrid } from './Pagination';
import css from './Storefront.module.css';
const catalogLines = [...PRODUCT_LINES, {id:'accessories',label:'Аксесуари'}, {id:'sale',label:'Акції'}] as const;
type ProductLine = typeof catalogLines[number]['id'];
const cx = (value: string) =>
  value
    .split(' ')
    .map(key => css[key] || key)
    .join(' ');
const catalogSortOptions = [
  { value: 'newest', label: 'Спочатку нові' },
  { value: 'name', label: 'За назвою' },
  { value: 'price_asc', label: 'Спочатку дешевші' },
  { value: 'price_desc', label: 'Спочатку дорожчі' },
];

function CatalogFilter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const currentLabel =
    options.find(option => option.value === value)?.label ?? value;
  const rowContents = (
    <>
      <span>{label}</span>
      <span className={cx('catalog-filter-value')}>{currentLabel}</span>
      <span className={cx('catalog-filter-arrow')} aria-hidden="true" />
    </>
  );

  return (
    <div className={cx('catalog-filter')}>
      <details className={cx('catalog-filter-desktop')} name="catalog-filters">
        <summary className={cx('catalog-filter-row')}>{rowContents}</summary>
        <ul className={cx('catalog-filter-options')}>
          {options.map(option => (
            <li key={option.value}>
              <button
                type="button"
                aria-pressed={option.value === value}
                onClick={event => {
                  const details = event.currentTarget.closest('details');
                  onChange(option.value);
                  if (details) {
                    details.open = false;
                    details.querySelector('summary')?.focus();
                  }
                }}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      </details>
      <label className={cx('catalog-filter-row catalog-filter-mobile')}>
        {rowContents}
        <select
          aria-label={label}
          value={value}
          onChange={event => onChange(event.target.value)}
        >
          {options.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

import type { Product } from '@/types/store';

const CatalogCard = memo(function CatalogCard({ product, added, add, open }: {
  product: Product;
  added: boolean;
  add: (product: Product, sourceId?: string) => void;
  open: (product: Product, section?: 'reviews', variantId?: string) => void;
}) {
  return <ProductCard product={product} busy={false} added={added}
    onAdd={sourceId => add(product, sourceId)}
    onOpen={(section, variantId) => open(product, section, variantId)}
  />;
});

export default function App({ initialCatalog }: { initialCatalog?: CatalogPageResponse }) {
  const banners = useQuery({
    queryKey: ['catalog', 'banners'],
    queryFn: fetchStoreBanners,
    staleTime: 5 * 60_000,
  });
  const { data: storeInfo } = useQuery({
    queryKey: ['catalog', 'info'],
    queryFn: fetchStoreInfo,
  });
  const info = storeInfo?.info;
  const journalSection = useRef<HTMLElement>(null);
  const [journalRequested, setJournalRequested] = useState(false);

  useEffect(() => {
    const section = journalSection.current;
    if (!section) return;
    if (typeof IntersectionObserver === 'undefined') {
      setJournalRequested(true);
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setJournalRequested(true);
          observer.disconnect();
        }
      },
      { rootMargin: '160px 0px' }
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const journal = useQuery({
    queryKey: ['catalog', 'journal'],
    queryFn: fetchStoreJournal,
    enabled: journalRequested,
    staleTime: 5 * 60_000,
  });
  const [category, setCategory] = useState('all');
  const [brand, setBrand] = useState('all');
  const [line, setLine] = useState<ProductLine | 'all'>('all');
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const catalogSection = useRef<HTMLElement>(null);
  const searchScrollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const [searchSubmissions, setSearchSubmissions] = useState(0);
  useEffect(() => () => clearTimeout(searchScrollTimer.current), []);
  const facets = useQuery({
    queryKey: ['catalog', 'facets'],
    queryFn: fetchCatalogFacets,
    enabled: filtersOpen,
    staleTime: 5 * 60_000,
  });
  const desktop = useDesktop();
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogSort, setCatalogSort] = useState('newest');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);
  const [restored, setRestored] = useState(false);
  const filterKey = JSON.stringify([
    category,
    brand,
    line,
    debouncedSearch,
    catalogSort,
  ]);
  const previousFilters = useRef(filterKey);
  useEffect(() => {
    function navigateCatalog() {
      const [target, key, value] = location.hash.split('/');
      if (target && target !== '#catalog') return;
      const selected = catalogLines.find(item => item.id === key);
      if (key && !selected && key !== 'all' && !(key === 'brand' && value)) return;
      let name = 'all';
      if (key === 'brand') {
        try { name = decodeURIComponent(value); } catch { return; }
      }
      clearTimeout(searchScrollTimer.current);
      setBrand(name);
      setLine(selected?.id ?? 'all');
      setCategory('all');
      setSearch('');
      setDebouncedSearch('');
      setCatalogPage(1);
      setFiltersOpen(false);
      setCatalogSort('newest');
      if (target) requestAnimationFrame(() => catalogSection.current?.scrollIntoView({block:'start'}));
    }
    navigateCatalog();
    setRestored(true);
    window.addEventListener('hashchange', navigateCatalog);
    window.addEventListener('omee-catalog', navigateCatalog);
    return () => {
      window.removeEventListener('hashchange', navigateCatalog);
      window.removeEventListener('omee-catalog', navigateCatalog);
    };
  }, []);
  useEffect(() => {
    if (!restored) return;
    if (previousFilters.current !== filterKey) {
      previousFilters.current = filterKey;
      setCatalogPage(1);
    }
  }, [restored, filterKey]);
  const pageSize = catalogPageSize;
  const catalogFilters = [
    pageSize,
    category,
    brand,
    line,
    debouncedSearch,
    catalogSort,
  ] as const;
  const catalogParams = {
    limit: pageSize,
    category: category === 'all' ? '' : category,
    brand: brand === 'all' ? '' : brand,
    line: line === 'all' ? undefined : line,
    search: debouncedSearch,
    sort: catalogSort,
  };
  // Seed both layouts before the browser resolves the desktop breakpoint.
  const firstPage = !restored && category === 'all' && brand === 'all' &&
    line === 'all' && !debouncedSearch && catalogSort === 'newest'
    ? initialCatalog : undefined;
  const desktopCatalog = useQuery<CatalogPageResponse>({
    queryKey: ['catalog', 'page', catalogPage, ...catalogFilters],
    initialData: catalogPage === 1 ? firstPage : undefined,
    enabled: restored && desktop,
    placeholderData: (previous, query) =>
      catalogFilters.every(
        (filter, index) => filter === query?.queryKey[index + 3]
      )
        ? previous
        : undefined,
    queryFn: ({ signal }) =>
      fetchCatalogPage({ ...catalogParams, page: catalogPage }, signal),
    staleTime: 60_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: 1,
  });
  const mobileCatalog = useInfiniteQuery({
    queryKey: ['catalog', 'page', 'mobile', ...catalogFilters],
    initialData: firstPage ? { pages: [firstPage], pageParams: [1] } : undefined,
    enabled: restored && !desktop,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      fetchCatalogPage({ ...catalogParams, page: pageParam }, signal),
    getNextPageParam: last =>
      last.page < last.pages ? last.page + 1 : undefined,
    staleTime: 60_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: 1,
  });
  const pageQuery = desktop ? desktopCatalog : mobileCatalog;
  const catalogTotal = desktop
    ? desktopCatalog.data?.total
    : mobileCatalog.data?.pages[0]?.total;
  useEffect(() => {
    if (!desktop || !desktopCatalog.data || desktopCatalog.isPlaceholderData)
      return;
    const lastPage = Math.max(1, desktopCatalog.data.pages);
    if (catalogPage > lastPage) setCatalogPage(lastPage);
  }, [
    catalogPage,
    desktop,
    desktopCatalog.data,
    desktopCatalog.isPlaceholderData,
  ]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [initialVariantId, setInitialVariantId] = useState<string>();
  const [startWithReviews, setStartWithReviews] = useState(false);
  const {
    data: fullProduct,
    isPending: productLoading,
    error: productError,
  } = useQuery({
    queryKey: ['catalog', 'product', selectedProduct?.id],
    queryFn: () => fetchProduct(selectedProduct!.id),
    enabled: Boolean(selectedProduct),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: 'always',
    retry: 1,
  });
  const [lastAdded, setLastAdded] = useState('');
  const [cartNotice, setCartNotice] = useState<{ message: string } | null>(null);
  useEffect(() => {
    if (!cartNotice) return;
    const timer = window.setTimeout(() => setCartNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [cartNotice]);
  const openCart = useCartStore(state => state.openCart);
  const aboutParagraphs = (info?.description || '')
    .split(/\n\s*\n/)
    .map(paragraph => paragraph.trim())
    .filter(Boolean);
  const aboutSections = aboutParagraphs.slice(
    1,
    aboutParagraphs.length > 3 ? -1 : undefined
  );
  const aboutTagline =
    aboutParagraphs.length > 3 ? aboutParagraphs.at(-1) : null;
  const visible = useMemo(() => desktop
    ? (desktopCatalog.data?.products ?? [])
    : [
        ...new Map(
          mobileCatalog.data?.pages.flatMap(page =>
            page.products.map(product => [product.id, product] as const)
          )
        ).values(),
      ], [desktop, desktopCatalog.data, mobileCatalog.data]);

  const openProduct = useCallback((product: Product, section?: 'reviews', variantId?: string) => {
    setInitialVariantId(variantId);
    setStartWithReviews(section === 'reviews');
    setSelectedProduct(product);
  }, []);

  const addProduct = useCallback((product: Product, sourceProductId?: string) => {
    const { items, addToCart } = useCartStore.getState();
    const variants = availableVariants(product);
    const variant = sourceProductId
      ? variants.find(v => v.sourceProductId === sourceProductId)
      : variants[0];
    if (product.variants?.length && !variant) return;
    const chosen = withPackaging(product, variant);
    const cartProductId = variant?.sourceProductId || product.id;
    if (!canAddProduct(chosen)) return;
    const current =
      items.find(item => item.productId === cartProductId)?.qty || 0;
    if (current >= Math.min(99, chosen.stock ?? 99)) {
      setCartNotice({ message: 'У кошику вже максимальна доступна кількість цього товару.' });
      return;
    }
    addToCart(cartProductId);
    setLastAdded(product.id);
    setCartNotice({ message: product.title + ' — додано до кошика.' });
  }, []);
  const renderCard = useCallback((product: Product) => (
    <CatalogCard key={product.id} product={product} added={lastAdded === product.id}
      add={addProduct} open={openProduct} />
  ), [lastAdded, addProduct, openProduct]);
  const modalOpen = selectedProduct && fullProduct?.id === selectedProduct.id && !productError;
  const notice = cartNotice && (
    <div className={cx('cart-notice')}>
      <div role="status">{cartNotice.message}</div>
      <button
        type="button"
        className={cx('cart-notice-link')}
        onClick={() => {
          setCartNotice(null);
          setSelectedProduct(null);
          openCart();
        }}
      >
        Переглянути кошик →
      </button>
      <button
        type="button"
        className={cx('cart-notice-close')}
        aria-label="Закрити повідомлення кошика"
        onClick={() => setCartNotice(null)}
      >
        ×
      </button>
    </div>
  );
  return (
    <>
      {!modalOpen && notice}
      <main>
        {info?.announcement && (
          <div className={cx('announcement')}>{info.announcement}</div>
        )}
        {banners.isPending ? (
          <div className={cx('hero-placeholder')} aria-hidden="true" />
        ) : (
          <HeroCarousel banners={banners.data?.banners ?? []} />
        )}
        <section
          ref={catalogSection}
          className={cx('section')}
          id="catalog"
          aria-labelledby="catalog-heading"
          tabIndex={-1}
        >
          <div className={cx('container')}>
            <h2 className={cx('section__title')} id="catalog-heading">
              {brand !== 'all' ? brand : catalogLines.find(item => item.id === line)?.label ?? 'Каталог'}
            </h2>
            <section
              className={cx('catalog-filters')}
              aria-label="Фільтри каталогу"
            >
              <form
                className={cx('catalog-search')}
                role="search"
                aria-label="Пошук у каталозі"
                onSubmit={event => {
                  event.preventDefault();
                  const query = search.trim();
                  if (query) {
                    setCategory('all');
                    setBrand('all');
                    setLine('all');
                  }
                  setDebouncedSearch(query);
                  setCatalogPage(1);
                  clearTimeout(searchScrollTimer.current);
                  const showResults = () => {
                    catalogSection.current?.focus({ preventScroll: true });
                    catalogSection.current?.scrollIntoView({ block: 'start' });
                  };
                  if (
                    window.matchMedia('(prefers-reduced-motion: reduce)')
                      .matches
                  ) {
                    showResults();
                  } else {
                    setSearchSubmissions(count => count + 1);
                    searchScrollTimer.current = setTimeout(showResults, 360);
                  }
                }}
              >
                <div className={cx('catalog-search-field')}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <circle cx="10.5" cy="10.5" r="5.5" />
                    <path d="m14.5 14.5 5 5" />
                  </svg>
                  <input
                    type="search"
                    aria-label="Пошук за назвою або артикулом"
                    placeholder="Я шукаю"
                    enterKeyHint="search"
                    value={search}
                    onChange={event => {
                      clearTimeout(searchScrollTimer.current);
                      setSearch(event.target.value);
                    }}
                  />
                </div>
                <div className={cx('catalog-search-button')}>
                  <button type="submit" className={cx('catalog-search-submit')}>
                    Знайти
                  </button>
                  {searchSubmissions > 0 && (
                    <span
                      key={searchSubmissions}
                      className={cx('search-stars')}
                      aria-hidden="true"
                    >
                      {Array.from({ length: 6 }, (_, index) => (
                        <span key={index} />
                      ))}
                    </span>
                  )}
                </div>
              </form>
              <div className={cx('catalog-filter-header')}>
                <button
                  type="button"
                  className={cx('catalog-filter-toggle')}
                  aria-expanded={filtersOpen}
                  aria-controls="catalog-filter-options"
                  onClick={() => setFiltersOpen(open => !open)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 3v18M12 3v18M19 3v18" />
                    <path d="M3 15h4M10 8h4M17 13h4" strokeWidth="3" />
                  </svg>
                  Фільтри
                  <span
                    className={cx('catalog-filter-arrow')}
                    aria-hidden="true"
                  />
                </button>
              </div>
              <div
                className={cx('catalog-filter-options-panel')}
                id="catalog-filter-options"
                hidden={!filtersOpen}
              >
                <div
                  className={cx('product-lines')}
                  role="group"
                  aria-label="Лінійка товарів"
                >
                  {[
                    { id: 'all', label: 'Усі товари' } as const,
                    ...catalogLines,
                  ].map(item => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={line === item.id}
                      onClick={() => {
                        setLine(item.id);
                        setCategory('all');
                        setBrand('all');
                        setSearch('');
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {facets.isPending && (
                  <p role="status">Завантаження фільтрів…</p>
                )}
                {facets.isError && (
                  <p role="alert">
                    Не вдалося завантажити бренди й категорії.{' '}
                    <button type="button" onClick={() => void facets.refetch()}>
                      Повторити
                    </button>
                  </p>
                )}
                <CatalogFilter
                  label="Бренд"
                  value={brand}
                  options={[
                    { value: 'all', label: 'Усі бренди' },
                    ...(facets.data?.brands ?? []).map(name => ({
                      value: name,
                      label: name,
                    })),
                  ]}
                  onChange={setBrand}
                />
                <CatalogFilter
                  label="Категорія товарів"
                  value={category}
                  options={[
                    { value: 'all', label: 'Усі категорії' },
                    ...(facets.data?.categories ?? []).map(name => ({
                      value: name,
                      label: name,
                    })),
                  ]}
                  onChange={setCategory}
                />
                <CatalogFilter
                  label="Сортування"
                  value={catalogSort}
                  options={catalogSortOptions}
                  onChange={setCatalogSort}
                />
              </div>
              <div className={cx('catalog-filter-footer')}>
                <p className={cx('catalog-count')} role="status">
                  Знайдено: {catalogTotal ?? '…'}
                </p>
                {filtersOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setBrand('all');
                      setCategory('all');
                      setSearch('');
                      setLine('all');
                      setCatalogSort('newest');
                      setCatalogPage(1);
                    }}
                  >
                    Скинути
                  </button>
                )}
              </div>
            </section>
            {pageQuery.isPending && (
              <>
                <p role="status">Завантаження товарів…</p>
                <div className={cx('catalog-placeholder')} aria-hidden="true">
                  {Array.from({ length: 4 }, (_, index) => (
                    <span key={index} />
                  ))}
                </div>
              </>
            )}
            {pageQuery.isError && (
              <p role="alert">
                Помилка завантаження каталогу.{' '}
                <button type="button" onClick={() => void pageQuery.refetch()}>
                  Повторити
                </button>
              </p>
            )}
            {pageQuery.isSuccess && (
              <ProductResults
                key={JSON.stringify([
                  line,
                  brand,
                  category,
                  debouncedSearch,
                  catalogPage,
                  catalogSort,
                ])}
                products={visible}
                serverPage
                renderItem={renderCard}
              />
            )}
            <Pagination
              label="Сторінки каталогу"
              total={catalogTotal ?? 0}
              size={pageSize}
              page={
                desktop ? catalogPage : (mobileCatalog.data?.pages.length ?? 1)
              }
              shown={visible.length}
              busy={pageQuery.isFetching}
              onChange={next => {
                if (!desktop) {
                  if (mobileCatalog.hasNextPage)
                    void mobileCatalog.fetchNextPage();
                  return;
                }
                setCatalogPage(next);
                catalogSection.current?.scrollIntoView({ block: 'start' });
              }}
            />
            {pageQuery.isSuccess &&
              !pageQuery.isFetching &&
              !visible.length && (
                <p role="status">
                  {(line === 'sale' || line === 'accessories') && brand === 'all' && category === 'all' && !debouncedSearch
                    ? <>{line === 'sale' ? 'Зараз немає акційних товарів.' : 'Аксесуарів поки немає.'} <a href="/#catalog/all"><u>Усі товари</u></a></>
                    : catalogTotal === 0 &&
                  category === 'all' &&
                  brand === 'all' &&
                  line === 'all' &&
                  !debouncedSearch
                    ? 'Каталог наповнюється. Товари з’являться після публікації.'
                    : 'Товарів за цим запитом немає.'}
                </p>
              )}
          </div>
        </section>
        <section
          ref={journalSection}
          className={cx('section section--alt')}
          id="media"
        >
          <div className={cx('container')}>
            <Link href="/blog" className={cx('journal-title-link')}>
              <h2 className={cx('section__title')}>Наш журнал про корисне</h2>
            </Link>
            <p>Статті, відео, фото та поради з догляду за волоссям.</p>

            {journalRequested && journal.isPending && (
              <p role="status">Завантаження матеріалів…</p>
            )}
            {journal.isError && (
              <p role="alert">
                Не вдалося завантажити матеріали.{' '}
                <button type="button" onClick={() => void journal.refetch()}>
                  Повторити
                </button>
              </p>
            )}
            <MediaGrid items={journal.data?.media ?? []} />
            <ArticleGrid as="ul" className={cx('useful-grid')}>
              {journal.data?.blog?.map(article => (
                <li className={cx('blog-card')} key={`article-${article.id}`}>
                  <p className={cx('blog-card__date')}>{article.date}</p>
                  <h3 className={cx('blog-card__title')}>
                    {article.slug ? (
                      <Link href={'/blog/' + article.slug}>
                        {article.title}
                      </Link>
                    ) : (
                      article.title
                    )}
                  </h3>
                  <p>{article.excerpt}</p>
                </li>
              ))}
            </ArticleGrid>
          </div>
        </section>
        <section
          className={cx('section section--alt')}
          id="about"
          aria-labelledby="about-heading"
        >
          <div className={cx('container about__layout')}>
            <div>
              <p className={cx('about__eyebrow')}>Про магазин</p>
              <h2 className={cx('section__title')} id="about-heading">
                {info?.heading || BRAND.name}
              </h2>
              {aboutParagraphs[0] && (
                <p className={cx('about__lead')}>{aboutParagraphs[0]}</p>
              )}
            </div>
            {aboutSections.length > 0 && (
              <div className={cx('about__sections')}>
                {aboutSections.map((paragraph, index) => (
                  <div key={index}>
                    {index < 2 && (
                      <h3>{index === 0 ? 'Наша місія' : 'Наші цілі'}</h3>
                    )}
                    <p>{paragraph}</p>
                  </div>
                ))}
              </div>
            )}
            {aboutTagline && (
              <p className={cx('about__tagline')}>{aboutTagline}</p>
            )}
            <Reviews id="store-reviews" />
            <div id="buyers-info" className={cx('about__buyers')}>
              <DeliveryInfo embedded />
              <div className={cx('about__sections')}>
                <article id="payment">
                  <h4>Оплата</h4>
                  <p>
                    Доступні способи оплати відображаються під час оформлення
                    замовлення.
                  </p>
                </article>
                <article id="returns">
                  <h4>Повернення</h4>
                  <p>
                    Для звернення щодо повернення або обміну зв’яжіться з
                    магазином через контакти в особистому кабінеті чи на сайті.
                    Умови залежать від виду товару та вимог законодавства
                    України.
                  </p>
                </article>
                <article id="offer">
                  <h4>Договір оферти</h4>
                  <p>
                    Повний текст публічної оферти готується до публікації. До
                    його затвердження цей блок не є договором і не замінює
                    юридичних умов продажу.
                  </p>
                </article>
              </div>
            </div>
          </div>
        </section>
      </main>
      {selectedProduct && productLoading && (
        <p role="status" className={cx('container')}>
          Завантаження інформації про товар…
        </p>
      )}
      {selectedProduct && productError && (
        <p role="alert" className={cx('container')}>
          Не вдалося завантажити деталі товару.{' '}
          <button type="button" onClick={() => setSelectedProduct(null)}>
            Закрити
          </button>
        </p>
      )}
      {selectedProduct && modalOpen && (
          <ProductModal
            key={selectedProduct.id}
            cartNotice={notice}
            initialVariantId={initialVariantId}
            startWithReviews={startWithReviews}
            product={
              fullProduct?.id === selectedProduct.id
                ? fullProduct
                : selectedProduct
            }
            busy={productLoading || Boolean(productError)}
            added={lastAdded === selectedProduct.id}
            onAdd={sourceProductId =>
              addProduct(selectedProduct, sourceProductId)
            }
            onClose={() => setSelectedProduct(null)}
          />
        )}
    </>
  );
}
