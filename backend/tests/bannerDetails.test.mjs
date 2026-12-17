import test from 'node:test';
import assert from 'node:assert/strict';
import {contentRepository} from '../src/models/content.js';

const imageUrl='https://res.cloudinary.com/demo/image/upload/v1/omee/images/existing.jpg';
const data={title:'Brand',imageUrl,link:'/#catalog/filters?brand=WOW+%26+LOVE',isActive:true};

test('banner filter update matches the stored image and does not write the image column',async()=>{
 const repo=contentRepository({query:async(sql,params)=>{
  assert.match(sql,/SET title=\$1,link=\$2,is_active=\$3 WHERE id=\$4 AND image_url=\$5 RETURNING id/);
  assert.deepEqual(params,[data.title,data.link,data.isActive,'banner',imageUrl]);
  return {rows:[{id:'banner'}]};
 }});
 assert.deepEqual(await repo.saveBannerDetailsIfSameImage(data,'banner'),{id:'banner'});
});

test('a changed image cannot use the metadata-only update',async()=>{
 const repo=contentRepository({query:async(_sql,params)=>{
  assert.notEqual(params[4],imageUrl);
  return {rows:[]};
 }});
 assert.equal(await repo.saveBannerDetailsIfSameImage({...data,imageUrl:'https://example.test/replacement.png'},'banner'),null);
});
