import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalogFacets,loadCatalogPage} from '../src/models/catalog.js';
test('catalog menu categories are grouped by the same classifier as listing', async () => {
 let facetSql;
 const facets=await loadCatalogFacets({query:async sql=>{ facetSql=sql; return {rows:[
  {category:'Шампуні',brand:'OMEE',line:'hair'},
  {category:'Шампуні',brand:'Другий бренд',line:'hair'},
  {category:'Креми',brand:'OMEE',line:'body'}
 ]}; }});
 assert.deepEqual(facets.categoriesByLine,{hair:['Шампуні'],body:['Креми'],other:[]});
 assert.equal(facets.brands.length,2);
 let listingSql;
 await loadCatalogPage({query:async sql=>{
  if(sql.startsWith('SELECT count')){listingSql=sql;return {rows:[{total:0}]};}
  return {rows:[]};
 }},{line:'hair',category:'Шампуні'});
 const expr=facetSql.slice(facetSql.indexOf('CASE'),facetSql.indexOf(' END AS line')+4);
 assert.ok(expr.length>100 && listingSql.includes(expr));
 assert.match(facetSql,/p\.is_active AND c\.is_active/);
});
