'use client';
import { useAuthStore } from '@/store/auth';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useCartStore } from '@/store/cart';
import CartIcon from '@/components/CartIcon/CartIcon';
import AdminIcon from '@/app/admin/AdminIcon';
import Container from '../Container/Container';
import BrandLogo from '../BrandLogo/BrandLogo';
import ThemeToggle from '../ThemeToggle/ThemeToggle';
import css from '../shared/Layout.module.css';
import { useQuery } from '@tanstack/react-query';
import { fetchCatalogFacets, fetchStoreInfo } from '@/services/storeApi';
import { BUYER_LINKS } from '@/constants/buyerLinks';
import { careCategoryKey } from '@/utils/catalogNavigation';
import { useFavorites } from '@/hooks/useFavorites';

const wishlistIcon = (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    aria-hidden="true"
  >
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
  </svg>
);

const ordersIcon = (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    aria-hidden="true"
  >
    <rect x="4" y="3" width="16" height="18" rx="3" />
    <path d="M8 8h8M8 12h8M8 16h5" />
  </svg>
);

export default function Header() {
  const user = useAuthStore(state => state.user);
  const pathname = usePathname();
  const [openForPath, setOpenForPath] = useState<string | null>(null);
  const open = openForPath !== null && openForPath === pathname;
  const header = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const itemsCount = useCartStore(state => state.items.reduce((sum, item) => sum + item.qty, 0));
  const openCart = useCartStore(state => state.openCart);
  const { ids } = useFavorites();
  const accountLabel = user ? user.name.trim() || user.email : 'Увійти';
  const accountHref = user ? '/profile' : '/login';
  const accountTitle = user ? `Профіль: ${accountLabel}` : 'Увійти';
  const [brandsOpen, setBrandsOpen] = useState(false);
  const [careOpen, setCareOpen] = useState<'hair' | 'body' | null>(null);
  const careButtons = useRef<Partial<Record<'hair' | 'body', HTMLButtonElement | null>>>({});
  const brandsButton = useRef<HTMLButtonElement>(null);
  const [buyersOpen, setBuyersOpen] = useState(false);
  const buyersButton = useRef<HTMLButtonElement>(null);
  const storeInfo = useQuery({
    queryKey: ['catalog', 'info'],
    queryFn: fetchStoreInfo,
    enabled: buyersOpen,
  });
  const brands = useQuery({
    queryKey: ['catalog','facets'], queryFn: fetchCatalogFacets,
    enabled: brandsOpen || !!careOpen, staleTime: 300000,
  });
  function closeMenu() {
    setOpenForPath(null);
    setBrandsOpen(false);
    setBuyersOpen(false);
    setCareOpen(null);
  }
  function catalogLink(key: string, title: string, style?: string) {
    const hash = '#catalog/' + key;
    return <a key={key} href={'/' + hash} className={style} onClick={event => {
      closeMenu();
      if (pathname === '/' && location.hash === hash && !event.ctrlKey && !event.metaKey)
        window.dispatchEvent(new Event('omee-catalog'));
    }}>{title}</a>;
  }
  function careMenu(line: 'hair' | 'body', label: string) {
    const active = careOpen === line;
    const categories = brands.data?.categoriesByLine?.[line] ?? [];
    function openCare() {
      setBrandsOpen(false);
      setBuyersOpen(false);
      setCareOpen(line);
    }
    return <div className={css.brandMenu} onPointerEnter={event => {
      if (event.pointerType === 'mouse' && !open) openCare();
    }} onPointerLeave={event => {
      if (event.pointerType === 'mouse' && !open && !event.currentTarget.contains(document.activeElement))
        setCareOpen(current => current === line ? null : current);
    }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget))
        setCareOpen(current => current === line ? null : current);
    }}>
      <button type="button" ref={node => { careButtons.current[line] = node; }}
        aria-expanded={active} aria-controls={active ? 'catalog-categories-' + line : undefined}
        onClick={event => {
          if (event.detail > 0 && !open && matchMedia('(hover: hover)').matches) openCare();
          else if (active) setCareOpen(null);
          else openCare();
        }}>{label}</button>
      {active && <div id={'catalog-categories-' + line} className={css.brandList + ' ' + css.careList}>
        {catalogLink(line, line === 'hair' ? 'Усі товари для волосся' : 'Усі товари для тіла')}
        {brands.isPending && <span>Завантаження…</span>}
        {brands.isError && <button type="button" onClick={() => void brands.refetch()}>Повторити</button>}
        {categories.map(name => catalogLink(careCategoryKey(line, name), name))}
        {brands.isSuccess && categories.length === 0 && <span>Категорій поки немає</span>}
      </div>}
    </div>;
  }
  function showCart() {
    closeMenu();
    openCart();
  }
  const favoritesShortcut = (
    <Link
      className={css.accountShortcut}
      href="/profile/wishlist"
      aria-label={`Список бажань${user ? `: ${ids.size}` : ''}`}
      title="Список бажань"
      onClick={closeMenu}
    >
      {wishlistIcon}
      {user && ids.size > 0 && (
        <span className={css.shortcutCount}>{ids.size}</span>
      )}
    </Link>
  );
  const cartShortcut = (
    <button
      type="button"
      className={`${css.accountShortcut} ${css.cartButton}`}
      onClick={showCart}
      aria-label={`Кошик: ${itemsCount}`}
      title="Кошик"
    >
      <CartIcon />
      {itemsCount > 0 && (
        <span className={css.shortcutCount}>{itemsCount}</span>
      )}
    </button>
  );

  useEffect(() => {
    if (!open && !brandsOpen && !buyersOpen && !careOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !header.current?.contains(event.target)
      ) {
        closeMenu();
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (careOpen) {
          setCareOpen(null);
          careButtons.current[careOpen]?.focus();
        } else if (buyersOpen) {
          setBuyersOpen(false);
          buyersButton.current?.focus();
        } else if (brandsOpen) {
          setBrandsOpen(false);
          brandsButton.current?.focus();
        } else {
          closeMenu();
          menu.current?.focus();
        }
      }
    }
    const desktop = window.matchMedia('(min-width: 1100px)');
    function onDesktop() {
      closeMenu();
    }

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    desktop.addEventListener('change', onDesktop);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', onDesktop);
    };
  }, [open, brandsOpen, buyersOpen, careOpen]);
  return (
    <header ref={header} className={css.header}>
      <Container>
        <div className={css.inner}>
          <Link className={css.logo} href="/" onClick={closeMenu}>
            <BrandLogo />
          </Link>
          <div className={css.mobileActions}>
            {favoritesShortcut}
            {cartShortcut}
            <ThemeToggle iconOnly />
            <Link
              className={css.accountShortcut}
              href={accountHref}
              aria-label={accountTitle}
              title={accountTitle}
              onClick={closeMenu}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <circle cx="12" cy="8" r="3.5" />
                <path d="M4.5 20v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1" />
              </svg>
            </Link>
            <button
              ref={menu}
              type="button"
              className={css.menu}
              aria-label={open ? 'Закрити меню' : 'Відкрити меню'}
              aria-controls="navigation"
              aria-expanded={open}
              onClick={() => open ? closeMenu() : setOpenForPath(pathname)}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path
                  d={open ? 'm6 6 12 12M18 6 6 18' : 'M4 6h16M4 12h16M4 18h16'}
                />
              </svg>
            </button>
          </div>
          <nav
            id="navigation"
            aria-label="Головне меню"
            className={css.nav}
            data-open={open}
          >
            {careMenu('hair','Догляд за волоссям')}
            {careMenu('body','Догляд за тілом')}
            <div className={css.brandMenu} onPointerEnter={e => {
              if (e.pointerType === "mouse" && !open) { setCareOpen(null); setBuyersOpen(false); setBrandsOpen(true); }
            }} onBlur={e => {
              if (!e.currentTarget.contains(e.relatedTarget)) setBrandsOpen(false);
            }} onPointerLeave={e => {
              if (e.pointerType === 'mouse' && !open) setBrandsOpen(false);
            }}>
              <button type="button" ref={brandsButton} aria-expanded={brandsOpen} aria-controls="brand-list"
                onClick={e => { setCareOpen(null); setBuyersOpen(false); setBrandsOpen(e.detail > 0 && !open && matchMedia("(hover: hover)").matches ? true : !brandsOpen); }}>Бренди</button>
              {brandsOpen && <div id="brand-list" className={css.brandList}>
                <strong>Усі бренди</strong>
                {brands.isPending && <span>Завантаження…</span>}
                {brands.isError && <button type="button" onClick={() => void brands.refetch()}>Повторити</button>}
                {brands.data?.brands.map(name => catalogLink('brand/' + encodeURIComponent(name),name))}
                {brands.data?.brands.length === 0 && <span>Брендів поки немає</span>}
              </div>}
            </div>
            {catalogLink('accessories','Аксесуари')}
            {catalogLink('sale','Акції',css.sale)}
            <Link href="/#media" onClick={closeMenu}>
              Журнал про корисне
            </Link>
            <div className={css.brandMenu} onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setBuyersOpen(false);
            }}>
              <button type="button" ref={buyersButton} aria-expanded={buyersOpen}
                aria-controls="buyer-links" onClick={() => {
                  setBrandsOpen(false);
                  setCareOpen(null);
                  setBuyersOpen(value => !value);
                }}>
                Покупцям
              </button>
              {buyersOpen && <div id="buyer-links" className={css.buyerList}>
                {BUYER_LINKS.filter(link =>
                  link.href !== '/offer' || !!storeInfo.data?.info?.offerVersion
                ).map(link => <Link key={link.href} href={link.href} onClick={closeMenu}>
                  {link.label}
                </Link>)}
              </div>}
            </div>
            {user?.role === 'ADMIN' && (
              <Link
                className={css.adminLink}
                href="/admin"
                aria-label="Панель адміністратора"
                title="Панель адміністратора"
                onClick={closeMenu}
              >
                <AdminIcon name="settings" />
                <span>Панель адміністратора</span>
              </Link>
            )}
            <div className={css.mobileAccount}>
              <Link href={accountHref} onClick={closeMenu}>
                {user ? 'Профіль' : 'Увійти'}
              </Link>
              <Link href="/profile/orders" className={css.mobileMenuAction} onClick={closeMenu}>
                {ordersIcon}
                <span>Мої замовлення</span>
              </Link>
              <Link href="/profile/wishlist" className={css.mobileMenuAction} onClick={closeMenu}>
                {wishlistIcon}
                <span>Список бажань{user && ids.size > 0 ? ` (${ids.size})` : ''}</span>
              </Link>
              <button
                type="button"
                className={css.mobileMenuAction}
                onClick={() => {
                  menu.current?.focus();
                  showCart();
                }}
              >
                <CartIcon />
                Кошик{itemsCount > 0 ? ` (${itemsCount})` : ''}
              </button>
              <ThemeToggle className={css.mobileMenuAction} />
            </div>
          </nav>
          <div className={css.actions}>
            <Link
              className={css.profileLink}
              href={accountHref}
              title={accountTitle}
              aria-label={accountTitle}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <circle cx="12" cy="8" r="3.5" />
                <path d="M4.5 20v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1" />
              </svg>
            </Link>
            <Link
              className={css.accountShortcut}
              href="/profile/orders"
              aria-label="Мої замовлення"
              title="Мої замовлення"
            >
              {ordersIcon}
            </Link>
            {favoritesShortcut}
            {cartShortcut}
            <ThemeToggle iconOnly />
          </div>
        </div>
      </Container>
    </header>
  );
}
