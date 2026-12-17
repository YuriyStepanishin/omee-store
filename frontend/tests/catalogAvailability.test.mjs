import test from 'node:test';
import assert from 'node:assert/strict';
import {initialPackaging} from '../src/components/ProductCard/productPackaging.ts';

test('a purchasable variant takes priority over an unavailable cover variant',()=>{
 const cover={id:'cover',stock:0,price:100,images:['cover.png']};
 const available={id:'available',stock:2,price:120,images:['available.png']};
 const product={coverImage:'cover.png'};
 assert.equal(initialPackaging(product,[cover,available]),available);
 assert.equal(initialPackaging(product,[cover]),cover);
 assert.equal(initialPackaging(product,[{...cover,stock:1},available]).id,'cover');
});
