export function careCategoryKey(line: 'hair' | 'body', category: string) {
  return line + '/' + encodeURIComponent(category);
}

export function readCatalogHash(hash: string) {
  const [target, key = '', encoded, ...extras] = hash.split('/');
  if ((target && target !== '#catalog') || extras.length) return null;
  if (key === 'brand' && !encoded) return null;
  if (encoded && key !== 'brand' && key !== 'hair' && key !== 'body') return null;
  try {
    return { target, key, value: encoded ? decodeURIComponent(encoded) : '' };
  } catch {
    return null;
  }
}
