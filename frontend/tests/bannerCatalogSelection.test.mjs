import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogSelectionLink, emptyCatalogSelection, readCatalogSelection,
} from '../src/utils/catalogSelection.ts';

test('a banner restores line, category, brand and sorting together', () => {
  const selection = { ...emptyCatalogSelection, line:'hair', category:'Маски / догляд +', brand:'OMEE & Co', sort:'price_asc' };
  const href = catalogSelectionLink(selection);
  assert.deepEqual(readCatalogSelection(href), selection);
  assert.deepEqual(readCatalogSelection(new URL(href,'https://example.test').hash), selection);
});
test('all products, legacy links and unsupported values remain distinct', () => {
  assert.equal(catalogSelectionLink(emptyCatalogSelection), '/#catalog');
  assert.deepEqual(readCatalogSelection('#catalog'), emptyCatalogSelection);
  for (const link of ['/products/existing','#catalog/brand/Limo','/offer','https://example.test/#catalog/filters?line=hair'])
    assert.equal(readCatalogSelection(link), null);
  assert.deepEqual(readCatalogSelection('#catalog/filters?line=invalid&sort=unknown'), emptyCatalogSelection);
});
