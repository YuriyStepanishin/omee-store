'use client';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import CartModal from '@/components/CartModal/CartModal';
import css from './StoreChrome.module.css';
export default function StoreChrome({ children }: { children: ReactNode }) {
 const pathname = usePathname() ?? '';
 if (pathname === '/admin' || pathname.startsWith('/admin/')) return <>{children}</>;
 return (
  <div className={css.christmas}>
   <Header />
   {children}
   <Footer />
   <CartModal />
  </div>
 );
}
