import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hasPromotionBadge,togglePromotionBadge} from '../src/utils/productPromotion.ts';

const badge={label:'Новинка',background:'#ffffff',color:'#000000'};
test('tag toggles the canonical promotion badge without changing other labels',()=>{
 const tagged=togglePromotionBadge([badge],true);
 assert.equal(hasPromotionBadge(tagged),true);
 assert.equal(tagged[1].label,'Акція');
 assert.equal(togglePromotionBadge(tagged,true),tagged);
 assert.deepEqual(togglePromotionBadge(tagged,false),[badge]);
 assert.equal(hasPromotionBadge([{...badge,label:' АКЦІЯ '}]),true);
});
test('toggling promotion cannot discard existing badges',()=>{
 const badges=Array.from({length:4},(_,i)=>({...badge,label:String(i)}));
 assert.equal(togglePromotionBadge(badges,true),badges);
});
