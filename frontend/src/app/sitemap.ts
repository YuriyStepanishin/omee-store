import type { MetadataRoute } from 'next';
import { productPath, siteOrigin } from '@/constants/site';
import { publishedProductIds } from '@/services/catalog-data.js';
import { publishedOffer } from '@/services/offer-data.js';
import { getArticles } from '@/services/articles.server';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [ids, articles, offer] = await Promise.all([
    publishedProductIds(), getArticles(), publishedOffer(),
  ]);
  const paths = [
    '/', '/blog', '/delivery', '/payment', '/returns',
    ...(offer ? ['/offer'] : []),
    ...articles.map(article => '/blog/' + encodeURIComponent(article.slug)),
    ...ids.map(productPath),
  ];
  return paths.map(path => ({ url: siteOrigin + path }));
}
