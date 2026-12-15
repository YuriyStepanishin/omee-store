export const metadata = { alternates: { canonical: '/' } };
import Storefront from '@/components/Storefront/Storefront';
import { firstCatalogPage } from '@/services/catalog-data.js';
import { catalogPageSize } from '@/utils/pagination';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const initialCatalog = await firstCatalogPage(catalogPageSize);
  return <Storefront initialCatalog={initialCatalog} />;
}
