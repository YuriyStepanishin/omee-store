import { randomBytes } from 'node:crypto';

export const metadata = { alternates: { canonical: '/' } };
import Storefront from '@/components/Storefront/Storefront';
import { firstCatalogPage } from '@/services/catalog-data.js';
import { catalogPageSize } from '@/utils/pagination';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const catalogSeed = randomBytes(8).toString('hex');
  const initialCatalog = await firstCatalogPage(catalogPageSize, catalogSeed);
  return <Storefront initialCatalog={initialCatalog} catalogSeed={catalogSeed} />;
}
