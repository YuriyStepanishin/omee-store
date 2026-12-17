import type { ProductBadge } from '../types/store';

export const MAX_PRODUCT_BADGES = 4;
const promotionBadge: ProductBadge = {label:'Акція',background:'#FADDE4',color:'#872840'};
const isPromotion = (badge: ProductBadge) => badge.label.trim().toLocaleLowerCase('uk-UA') === 'акція';

export function hasPromotionBadge(badges: readonly ProductBadge[]) {
  return badges.some(isPromotion);
}

export function togglePromotionBadge(badges: ProductBadge[], enabled: boolean): ProductBadge[] {
  if (!enabled) return badges.filter(badge => !isPromotion(badge));
  return hasPromotionBadge(badges) || badges.length >= MAX_PRODUCT_BADGES
    ? badges : [...badges, { ...promotionBadge }];
}
