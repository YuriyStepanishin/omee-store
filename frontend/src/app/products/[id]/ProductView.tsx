'use client';

import { useState } from 'react';
import ProductModal from '@/components/ProductModal/ProductModal';
import { addProductToCart } from '@/components/ProductCard/addProductToCart';
import type { Product } from '@/types/store';

export default function ProductView({ product }: { product: Product }) {
  const [notice, setNotice] = useState('');
  return <ProductModal standalone product={product} busy={false} added={false}
    onClose={() => {}}
    cartNotice={<p role="status">{notice}</p>}
    onAdd={id => {
      const result = addProductToCart(product, id);
      setNotice(result === 'added' ? 'Товар додано до кошика.' :
        result === 'limit' ? 'У кошику вже максимальна доступна кількість цього товару.' :
        'Це фасування недоступне.');
    }}
  />;
}
