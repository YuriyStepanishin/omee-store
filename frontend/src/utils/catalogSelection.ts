export const catalogLineOptions = [
  {id:'hair',label:'Догляд за волоссям'},
  {id:'body',label:'Догляд за тілом'},
  {id:'other',label:'Інші товари'},
  {id:'accessories',label:'Аксесуари'},
  {id:'sale',label:'Акції'},
] as const;
export const defaultCatalogSort = 'random' as const;
export const catalogSortOptions = [
  {value:defaultCatalogSort,label:'Випадковий порядок'},
  {value:'newest',label:'Спочатку нові'},
  {value:'name',label:'За назвою'},
  {value:'price_asc',label:'Спочатку дешевші'},
  {value:'price_desc',label:'Спочатку дорожчі'},
] as const;
export type CatalogSelection = {
  line: 'all' | typeof catalogLineOptions[number]['id'];
  category: string;
  brand: string;
  search: string;
  sort: typeof catalogSortOptions[number]['value'];
};
export const emptyCatalogSelection: CatalogSelection = {
  line:'all',category:'all',brand:'all',search:'',sort:defaultCatalogSort,
};
const prefix = '#catalog/filters?';

export function catalogSelectionLink(selection: CatalogSelection) {
  const query = new URLSearchParams();
  for (const key of ['line','category','brand','search','sort'] as const) {
    const value = selection[key].trim();
    if (value && value !== emptyCatalogSelection[key]) query.set(key,value);
  }
  return query.size ? '/' + prefix + query.toString() : '/#catalog';
}

export function readCatalogSelection(link: string): CatalogSelection | null {
  const hash = link.startsWith('/#') ? link.slice(1) : link;
  if (hash === '#catalog') return {...emptyCatalogSelection};
  if (!hash.startsWith(prefix)) return null;
  const query = new URLSearchParams(hash.slice(prefix.length));
  const line = catalogLineOptions.find(item => item.id === query.get('line'))?.id ?? 'all';
  const sort = catalogSortOptions.find(item => item.value === query.get('sort'))?.value ?? defaultCatalogSort;
  return {
    line, sort,
    category: query.get('category')?.trim().slice(0,120) || 'all',
    brand: query.get('brand')?.trim().slice(0,120) || 'all',
    search: query.get('search')?.trim().slice(0,120) || '',
  };
}
