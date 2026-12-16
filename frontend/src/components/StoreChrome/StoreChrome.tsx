'use client';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { FavoritesContext, useFavoriteIds } from '@/hooks/useFavorites';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import CartModal from '@/components/CartModal/CartModal';
import PromoTicker from './PromoTicker';
import css from './Snowfall.module.css';

function Snowfall() {
  return (
    <div className={css.snow} aria-hidden="true">
      {Array.from({ length: 32 }, (_, i) => (
        <span key={i} style={{
          left: ((i * 37 + 3) % 100) + '%',
          fontSize: (3 + i * 7 % 5) + 'px',
          animationDuration: (13 + i * 5 % 11) + 's',
          animationDelay: -(i * 7.31 % (13 + i * 5 % 11)) + 's',
        }} />
      ))}
    </div>
  );
}
export default function StoreChrome({ children }: { children: ReactNode }) {
 const pathname = usePathname() ?? '';
 if (pathname === '/admin' || pathname.startsWith('/admin/')) return <>{children}</>;
 return <FavoritesProvider><PromoTicker/><Header/>{children}<Footer/><Snowfall/><CartModal/></FavoritesProvider>;
}

function FavoritesProvider({ children }: { children: ReactNode }) {
  const favorites = useFavoriteIds();
  return <FavoritesContext.Provider value={favorites}>{children}</FavoritesContext.Provider>;
}
