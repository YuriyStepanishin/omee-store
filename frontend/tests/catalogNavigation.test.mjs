import {test} from 'node:test';
import assert from 'node:assert/strict';
import {careCategoryKey,readCatalogHash} from '../src/utils/catalogNavigation.ts';
test('care links preserve the selected line and the encoded category', () => {
 for (const key of ['hair','body']) {
  const category = 'Шампуні / догляд';
  assert.deepEqual(readCatalogHash('#catalog/'+careCategoryKey(key,category)), {target:'#catalog',key,value:category});
 }
 assert.deepEqual(readCatalogHash('#catalog/brand/OMEE'), {target:'#catalog',key:'brand',value:'OMEE'});
});
test('invalid and non-catalog hashes are ignored', () => {
 for (const hash of ['#about','#catalog/hair/%XX','#catalog/brand','#catalog/body/A/B'])
  assert.equal(readCatalogHash(hash),null);
});
