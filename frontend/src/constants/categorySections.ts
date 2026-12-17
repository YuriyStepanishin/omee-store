export const CATEGORY_SECTIONS = [
  { id: 'hair', label: 'Догляд за волоссям' },
  { id: 'body', label: 'Догляд за тілом' },
  { id: 'accessories', label: 'Аксесуари' },
] as const;
export type CategorySection = typeof CATEGORY_SECTIONS[number]['id'];
