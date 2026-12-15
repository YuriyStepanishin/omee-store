import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { productPath } from '@/constants/site';
import { publishedProduct } from '@/services/catalog-data.js';
import styles from '@/components/ProductModal/ProductModal.module.css';
import ProductView from './ProductView';

type Props = { params: Promise<{ id: string }> };
const load = cache(publishedProduct);
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await load((await params).id);
  if (!product) notFound();
  const title = [product.brand, product.title].filter(Boolean).join(' · ');
  const description = (product.description || title).replace(/\s+/g, ' ').slice(0, 160);
  const url = productPath(product.id);
  const images = product.image ? [product.image] : [];
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, images, locale: 'uk_UA' },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function ProductPage({ params }: Props) {
  const product = await load((await params).id);
  if (!product) notFound();
  return (
    <main className={styles.page}>
      <Link href="/#catalog">← До каталогу</Link>
      <ProductView product={product} />
    </main>
  );
}
