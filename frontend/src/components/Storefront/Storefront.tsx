'use client';
import HeroCarousel from '@/components/HeroCarousel/HeroCarousel';
import DeliveryInfo from '@/components/DeliveryInfo/DeliveryInfo';
import Reviews from '@/components/Reviews/Reviews';
import MediaPreview from '@/components/MediaPreview/MediaPreview';
import MediaCredit from '@/components/MediaCredit/MediaCredit';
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
import { PRODUCT_LINES, type ProductLine } from '@/constants/productLines';

import { useEffect, useRef, useState } from 'react';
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
import { useCart } from '@/hooks/useCart';
import { useDesktop } from '@/hooks/useDesktop';
import { pageNumbers } from '@/utils/pagination';
import css from './Storefront.module.css';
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
  const currentLabel = options.find(option => option.value === value)?.label ?? value;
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
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function NumberedPagination({
  page,
  pageCount,
  label,
  onChange,
}: {
  page: number;
  pageCount: number;
  label: string;
  onChange: (page: number) => void;
}) {
  if (pageCount < 2) return null;
  return (
    <nav className={cx('numbered-pagination')} aria-label={label}>
      <span aria-hidden="true">Сторінка</span>
      {pageNumbers(page, pageCount).map((number, index) =>
        number === 'gap' ? (
          <span key={`gap-${index}`} aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={number}
            type="button"
            aria-label={`Сторінка ${number}`}
            aria-current={number === page ? 'page' : undefined}
            onClick={() => onChange(number)}
          >
            {number}
          </button>
        )
      )}
    </nav>
  );
}
import type { Product } from '@/types/store';
export default function App() {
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
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setJournalRequested(true);
        observer.disconnect();
      }
    }, { rootMargin: '160px 0px' });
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
  const searchScrollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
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
  useEffect(() => {
    setCatalogPage(1);
  }, [category, brand, line, debouncedSearch, catalogSort]);
  const catalogFilters = [
    category,
    brand,
    line,
    debouncedSearch,
    catalogSort,
  ] as const;
  const catalogParams = {
    limit: 24,
    category: category === 'all' ? '' : category,
    brand: brand === 'all' ? '' : brand,
    line: line === 'all' ? undefined : line,
    search: debouncedSearch,
    sort: catalogSort,
  };
  const desktopCatalog = useQuery<CatalogPageResponse>({
    queryKey: ['catalog', 'page', catalogPage, ...catalogFilters],
    enabled: desktop,
    placeholderData: (previous, query) =>
      catalogFilters.every(
        (filter, index) => filter === query?.queryKey[index + 3]
      )
        ? previous
        : undefined,
    queryFn: ({ signal }) => fetchCatalogPage({ ...catalogParams, page: catalogPage }, signal),
    staleTime: 60_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: 1,
  });
  const mobileCatalog = useInfiniteQuery({
    queryKey: ['catalog', 'page', 'mobile', ...catalogFilters],
    enabled: !desktop,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => fetchCatalogPage({ ...catalogParams, page: pageParam }, signal),
    getNextPageParam: last => last.page < last.pages ? last.page + 1 : undefined,
    staleTime: 60_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    retry: 1,
  });
  const pageQuery = desktop ? desktopCatalog : mobileCatalog;
  const catalogTotal = desktop ? desktopCatalog.data?.total : mobileCatalog.data?.pages[0]?.total;
  useEffect(() => {
    if (!desktop || !desktopCatalog.data || desktopCatalog.isPlaceholderData) return;
    const lastPage = Math.max(1, desktopCatalog.data.pages);
    if (catalogPage > lastPage) setCatalogPage(lastPage);
  }, [catalogPage, desktop, desktopCatalog.data, desktopCatalog.isPlaceholderData]);
  const [busy, setBusy] = useState(false);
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
  const [cartNotice, setCartNotice] = useState('');
  const [usefulColumns, setUsefulColumns] = useState(3);
  const [usefulPage, setUsefulPage] = useState(0);
  const { items, addToCart, openCart } = useCart();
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
  useEffect(() => {
    const updateColumns = () =>
      setUsefulColumns(
        window.innerWidth >= 1200 ? 3 : window.innerWidth >= 768 ? 2 : 1
      );
    updateColumns();
    window.addEventListener('resize', updateColumns);
    return () => window.removeEventListener('resize', updateColumns);
  }, []);
  useEffect(() => {
    setUsefulPage(0);
  }, [usefulColumns]);
  const usefulPageSize = usefulColumns * 2;
  const usefulItems = [
    ...(journal.data?.media ?? []).map(item => ({ type: 'media' as const, item })),
    ...(journal.data?.blog ?? []).map(item => ({ type: 'article' as const, item })),
  ];
  const usefulPageCount = Math.ceil(usefulItems.length / usefulPageSize);
  const currentUsefulPage = Math.min(
    usefulPage,
    Math.max(0, usefulPageCount - 1)
  );
  const visibleUsefulItems = usefulItems.slice(
    currentUsefulPage * usefulPageSize,
    (currentUsefulPage + 1) * usefulPageSize
  );

  const visible = desktop
    ? desktopCatalog.data?.products ?? []
    : [...new Map(mobileCatalog.data?.pages.flatMap(page =>
        page.products.map(product => [product.id, product] as const)
      )).values()];
  function addProduct(product: Product, sourceProductId?: string) {
    const variants = availableVariants(product);
    const variant = sourceProductId
      ? variants.find(v => v.sourceProductId === sourceProductId)
      : variants[0];
    if (product.variants?.length && !variant) return;
    const chosen = withPackaging(product, variant);
    const cartProductId = variant?.sourceProductId || product.id;
    if (busy || !canAddProduct(chosen)) return;
    const current =
      items.find(item => item.productId === cartProductId)?.qty || 0;
    if (current >= Math.min(99, chosen.stock ?? 99)) {
      setCartNotice(
        'У кошику вже максимальна доступна кількість цього товару.'
      );
      return;
    }
    addToCart(cartProductId);
    setLastAdded(product.id);
    setCartNotice(product.title + ' — додано до кошика.');
  }
  return (
    <>
      <main>
        {cartNotice && (
          <div className={cx('cart-notice')} role="status" aria-live="polite">
            {cartNotice}{' '}
            <button
              type="button"
              className={cx('cart-notice-link')}
              onClick={openCart}
            >
              Переглянути кошик →
            </button>
          </div>
        )}
        {info?.announcement && (
          <div className={cx('announcement')}>{info.announcement}</div>
        )}
        <form
          className={cx('container catalog-search')}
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
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              showResults();
            } else {
              setSearchSubmissions(count => count + 1);
              // Let the stars spread before scrolling the search bar out of view.
              searchScrollTimer.current = setTimeout(showResults, 360);
            }
          }}
        >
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
          <div className={cx('catalog-search-button')}>
            <button type="submit" className={cx('catalog-search-submit')}>
              <span className={cx('search-evergreen')} aria-hidden="true">
                <span className={cx('search-twig')} />
                <span className={cx('search-ornament search-ornament-gold')} />
                <span className={cx('search-ornament search-ornament-rose')} />
              </span>
              Знайти
            </button>
            {searchSubmissions > 0 && (
              <span key={searchSubmissions} className={cx('search-stars')} aria-hidden="true">
                {Array.from({ length: 6 }, (_, index) => <span key={index} />)}
              </span>
            )}
          </div>
        </form>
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
            <h2 className={cx('section__title')} id="catalog-heading">Каталог</h2>
            <section className={cx('catalog-filters')} aria-label="Фільтри каталогу">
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
                  <span className={cx('catalog-filter-arrow')} aria-hidden="true" />
                </button>
              </div>
              <div id="catalog-filter-options" hidden={!filtersOpen}>
                <div className={cx('product-lines')} role="group" aria-label="Лінійка товарів">
                  {[
                    { id: 'all', label: 'Усі товари' } as const,
                    ...PRODUCT_LINES,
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
                {facets.isPending && <p role="status">Завантаження фільтрів…</p>}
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
                    ...(facets.data?.brands ?? []).map(name => ({ value: name, label: name })),
                  ]}
                  onChange={setBrand}
                />
                <CatalogFilter
                  label="Категорія товарів"
                  value={category}
                  options={[
                    { value: 'all', label: 'Усі категорії' },
                    ...(facets.data?.categories ?? []).map(name => ({ value: name, label: name })),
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
                  {Array.from({ length: 4 }, (_, index) => <span key={index} />)}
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
                renderItem={p => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    busy={busy}
                    added={lastAdded === p.id}
                    onAdd={sourceProductId => addProduct(p, sourceProductId)}
                    onOpen={(section, variantId) => {
                      setInitialVariantId(variantId);
                      setStartWithReviews(section === 'reviews');
                      setSelectedProduct(p);
                    }}
                  />
                )}
              />
            )}
            {desktop && (
              <NumberedPagination
                page={catalogPage}
                pageCount={desktopCatalog.data?.pages ?? 0}
                label="Сторінки каталогу"
                onChange={page => {
                  setCatalogPage(page);
                  catalogSection.current?.scrollIntoView({ block: 'start' });
                }}
              />
            )}
            {!desktop && mobileCatalog.hasNextPage && (
              <button
                type="button"
                className={cx('btn btn--ghost')}
                disabled={pageQuery.isFetching}
                onClick={() => void mobileCatalog.fetchNextPage()}
              >
                Показати ще{' '}
                {Math.min(
                  24,
                  Math.max(
                    0,
                    (catalogTotal ?? 0) - visible.length
                  )
                )}
              </button>
            )}
            {pageQuery.isSuccess && !pageQuery.isFetching && !visible.length && (
              <p role="status">
                {catalogTotal === 0 &&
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
        <section ref={journalSection} className={cx('section section--alt')} id="media">
          <div className={cx('container')}>
            <Link href="/blog" className={cx('journal-title-link')}>
              <h2 className={cx('section__title')}>Наш журнал про корисне</h2>
            </Link>
            <p>Статті, відео, фото та поради з догляду за волоссям.</p>

            {journalRequested && journal.isPending && <p role="status">Завантаження матеріалів…</p>}
            {journal.isError && (
              <p role="alert">
                Не вдалося завантажити матеріали.{' '}
                <button type="button" onClick={() => void journal.refetch()}>
                  Повторити
                </button>
              </p>
            )}
            <ul className={cx('useful-grid')}>
              {visibleUsefulItems.map(entry =>
                entry.type === 'media' ? (
                  <li
                    key={`media-${entry.item.id}`}
                    className={cx('media-card')}
                  >
                    <h3>{entry.item.title}</h3>
                    <MediaPreview
                      item={entry.item}
                      className={cx('media-frame')}
                    />
                    {entry.item.source?.provider !== 'Instagram' && (
                      <MediaCredit
                        item={entry.item}
                        className={cx('media-credit')}
                      />
                    )}
                  </li>
                ) : (
                  <li
                    className={cx('blog-card')}
                    key={`article-${entry.item.id}`}
                  >
                    <p className={cx('blog-card__date')}>{entry.item.date}</p>
                    <h3 className={cx('blog-card__title')}>
                      {entry.item.slug ? (
                        <Link href={'/blog/' + entry.item.slug}>
                          {entry.item.title}
                        </Link>
                      ) : (
                        entry.item.title
                      )}
                    </h3>
                    <p>{entry.item.excerpt}</p>
                  </li>
                )
              )}
            </ul>
            <NumberedPagination
              page={currentUsefulPage + 1}
              pageCount={usefulPageCount}
              label="Сторінки розділу Корисне"
              onChange={page => {
                setUsefulPage(page - 1);
                journalSection.current?.scrollIntoView({ block: 'start' });
              }}
            />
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
                    Наразі замовлення оформлюється з підтвердженням менеджером.
                    Онлайн-оплата ще не підключена; кошти на сайті не
                    списуються.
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
      {selectedProduct &&
        fullProduct?.id === selectedProduct.id &&
        !productError && (
          <ProductModal
            key={selectedProduct.id}
            initialVariantId={initialVariantId}
            startWithReviews={startWithReviews}
            product={
              fullProduct?.id === selectedProduct.id
                ? fullProduct
                : selectedProduct
            }
            busy={busy || productLoading || Boolean(productError)}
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
