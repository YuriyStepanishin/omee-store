import 'server-only';
import { getPool } from '../../../backend/src/config/db.js';
import { loadCatalogPage } from '../../../backend/src/models/catalog.js';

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
