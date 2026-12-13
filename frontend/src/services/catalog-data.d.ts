import type { CatalogPageResponse } from './storeApi';

export function firstCatalogPage(limit: number): Promise<CatalogPageResponse | undefined>;
