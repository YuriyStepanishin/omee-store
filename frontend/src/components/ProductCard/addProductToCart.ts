import type { Product } from '@/types/store';
import { useCartStore } from '@/store/cart';
import { canAddProduct } from './ProductCard';
import { availableVariants, withPackaging } from './productPackaging';

export function addProductToCart(product: Product, sourceProductId?: string) {
  const { items, addToCart } = useCartStore.getState();
  const variants = availableVariants(product);
  const variant = sourceProductId
    ? variants.find(v => v.sourceProductId === sourceProductId)
    : variants[0];
  if (product.variants?.length && !variant) return;
  const chosen = withPackaging(product, variant);
  const cartProductId = variant?.sourceProductId || product.id;
  if (!canAddProduct(chosen)) return;
  const current =
    items.find(item => item.productId === cartProductId)?.qty || 0;
  if (current >= Math.min(99, chosen.stock ?? 99)) {
    return 'limit';
  }
  addToCart(cartProductId);
  return 'added';
}
