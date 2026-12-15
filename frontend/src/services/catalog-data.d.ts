import type { CatalogPageResponse } from './storeApi';

export function firstCatalogPage(limit: number): Promise<CatalogPageResponse | undefined>;
export function publishedProduct(productId: string): Promise<import('@/types/store').Product | null>;
export function publishedProductIds(): Promise<string[]>;
