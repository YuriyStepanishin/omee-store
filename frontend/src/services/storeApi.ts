import type { CatalogResponse, CheckoutPayload, Product } from '@/types/store';
import { http } from './http';
export const fetchCatalog = async () => (await http.get<CatalogResponse>('/catalog', {params:{lightweight:1}})).data;
export interface CatalogPageResponse { products: Product[]; page: number; limit: number; total: number; pages: number; }
export interface CatalogPageFilters {page:number;limit?:number;search?:string;brand?:string;category?:string;line?:string;sort?:string;care?:string;seed?:string;}
export const fetchCatalogFacets = async () => (await http.get<{categories:string[];brands:string[];categoriesByLine?:Partial<Record<'hair'|'body'|'other',string[]>>}>('/catalog-facets')).data;
export const fetchCatalogPage = async (params:CatalogPageFilters, signal?:AbortSignal) => (await http.get<CatalogPageResponse>('/catalog-page', { params, signal })).data;
export const fetchCartProducts = async (ids:string[]) => (await http.post<{products:Product[]}>('/cart-products',{ids})).data;
export const fetchProduct = async (id: string) => (await http.get<Product>(`/catalog/${encodeURIComponent(id)}`)).data;
export const fetchStoreBanners = async () =>
  (await http.get<Pick<CatalogResponse, 'banners'>>('/store-banners')).data;
export const fetchStoreJournal = async () =>
  (await http.get<Pick<CatalogResponse, 'media' | 'blog'>>('/store-journal')).data;
export const fetchStoreInfo = async () => (await http.get<Pick<CatalogResponse,'info'>>('/store-info')).data;
export const checkoutOrder = async (payload: CheckoutPayload) => (await http.post<{
    checkout?: {data:string;signature:string};
    orderId: string;
    status: string;
    amount: number;
    message: string;
}>('/orders', payload)).data;
