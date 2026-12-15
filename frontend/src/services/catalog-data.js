import 'server-only';
import { canonicalProduct } from '../../../backend/src/models/productVariants.js';
import { getPool } from '../../../backend/src/config/db.js';
import { loadCatalog, loadCatalogPage } from '../../../backend/src/models/catalog.js';

export async function firstCatalogPage(limit) {
  if (!process.env.DATABASE_URL) return undefined;
  let timer;
  try {
    return await Promise.race([
      loadCatalogPage(getPool(), { page: 1, limit, sort: 'newest' }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Catalog timeout')), 3000);
      }),
    ]);
  } catch (error) {
    console.warn('Initial catalog unavailable, falling back to API', error.code ?? error.name);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export async function publishedProduct(productId) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(productId)) return null;
  const products = await loadCatalog(getPool(), { productId });
  return products[0] ?? null;
}

export async function publishedProductIds() {
  if (!process.env.DATABASE_URL && process.env.NODE_ENV !== 'production') return [];
  const { rows } = await getPool().query(`
    SELECT p.id FROM products p JOIN categories c ON c.id=p.category_id
    WHERE p.is_active AND c.is_active AND ${canonicalProduct}
    ORDER BY p.id`);
  return rows.map(row => row.id);
}
