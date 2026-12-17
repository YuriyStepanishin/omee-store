import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogCategorySchema, categorySchema} from '../src/validators/catalog.js';
import {catalogDictionaries} from '../src/models/catalogDictionaries.js';
import {loadCatalogPage} from '../src/models/catalog.js';

test('category section accepts three sections or legacy automatic; brands reject it', () => {
 const base = {name:'Категорія',slug:'category'};
 for (const section of ['hair','body','accessories',null]) {
  assert.equal(catalogCategorySchema.parse({...base,section}).section,section);
 }
 assert.equal(catalogCategorySchema.safeParse({...base,section:'sale'}).success,false);
 assert.equal(categorySchema.safeParse({...base,section:'hair'}).success,false);
});

test('saving and clearing the section do not rewrite products', async () => {
 const calls=[];
 const repo=catalogDictionaries({query:async(sql,args)=>{calls.push({sql,args});return {rows:[{id:'id'}]};}});
 await repo.save('categories',{name:'Крем',slug:'cream',isActive:true,section:'body'});
 assert.match(calls[0].sql,/INSERT INTO categories.*is_active,section/);
 assert.equal(calls[0].args[4],'body');
 await repo.save('categories',{name:'Крем',slug:'cream',isActive:true,section:null},'id');
 assert.match(calls[1].sql,/UPDATE categories.*section=\$5 WHERE id=\$6/);
 assert.equal(calls[1].args[4],null);
 await repo.list('categories');
 assert.match(calls[2].sql,/AS section FROM categories/);
});

test('category section has priority and promotions work independently of price', async () => {
 const sql=[];
 const pool={query:async text=>{sql.push(text);return {rows:text.startsWith('SELECT count')?[{total:0}]:[]};}};
 await loadCatalogPage(pool,{line:'body'});
 assert.match(sql[0],/CASE\s+WHEN to_jsonb\(c\)->>'section'.*THEN to_jsonb\(c\)->>'section'/);
 await loadCatalogPage(pool,{line:'accessories'});
 assert.match(sql[2],/THEN to_jsonb\(c\)->>'section'='accessories' ELSE concat_ws/);
 await loadCatalogPage(pool,{line:'sale'});
 assert.match(sql[4],/old_price > p.price OR EXISTS.*jsonb_array_elements.*'акція'/);
});
