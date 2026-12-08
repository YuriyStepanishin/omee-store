import { useId, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { http } from '@/services/http';
import type { ProductVariant } from '@/types/store';
import css from '../Admin.module.css';

export const units = [
  ['ml', 'мл'], ['l', 'л'], ['g', 'г'], ['kg', 'кг'],
] as const;

type Unit = (typeof units)[number][0];

export type VariantForm = {
  images: string[];
  key: string;
  altegioProductId: string;
  id?: string;
  volume: string;
  unit: Unit | '';
  price: string;
  oldPrice: string;
  stock: string;
  sku: string;
  isActive: boolean;
};

export function variantForm(key: string, variant?: ProductVariant): VariantForm {
  return {
    key,
    images: variant?.images ?? [],
    altegioProductId: variant?.altegioProductId ?? '',
    id: variant?.id,
    volume: variant?.volume?.toString() ?? '',
    unit: units.find(([id]) => id === variant?.unit)?.[0] ?? '',
    price: variant?.price.toString() ?? '',
    oldPrice: variant?.oldPrice?.toString() ?? '',
    stock: variant?.stock.toString() ?? '0',
    sku: variant?.sku ?? '',
    isActive: variant?.isActive ?? true,
  };
}

type VariantFieldsProps = {
  variants: VariantForm[];
  editing: boolean;
  onChange: (variants: VariantForm[]) => void;
};

async function fetchStock(id: string) {
  const { data } = await http.get<{ product: { id: string; stock: number | null } }>('/admin/settings/altegio', { params: { productId: id, stockOnly: 1 } });
  const stock = data.product?.stock;
  if (data.product?.id !== id || typeof stock !== 'number' || !Number.isSafeInteger(stock) || stock < 0 || stock > 1000000)
    throw Error('Altegio не повернув залишок у штуках.');
  return stock;
}

function StockButton({id, disabled, apply}: {id: string; disabled: boolean; apply: (stock: number) => void}) {
  const sync = useMutation({mutationFn: () => fetchStock(id)});
  return <div className={css.stockSync}>
    <button type="button" className={css.button} disabled={disabled || sync.isPending || !/^[1-9]\d*$/.test(id)}
      onClick={() => sync.mutate(undefined, {onSuccess: apply})}>
      {sync.isPending ? 'Отримуємо…' : '↻ Синхронізувати залишок'}
    </button>
    {sync.error && <small role="alert">{sync.error.message}</small>}
    {sync.isSuccess && <small role="status">Отримано {sync.data} шт.</small>}
  </div>;
}

export default function VariantFields({ variants, onChange, onStock, busy }: VariantFieldsProps & {
  onStock: (key: string, id: string, stock: number) => void;
  busy: boolean;
}) {
  const heading = useId();
  const catalogList = useId();
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const catalog = useQuery({
    queryKey: ['admin', 'altegio', 'catalog'],
    enabled: focusedKey !== null,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await http.get<{ products: { id: string; title: string }[] }>('/admin/settings/altegio', { signal, timeout: 60000 });
      return data.products;
    },
  });
  function update(index: number, values: Partial<VariantForm>) {
    onChange(variants.map((row, i) => i === index ? { ...row, ...values } : row));
  }

  return (
    <section className={css.variantList} aria-labelledby={heading}>
      <h3 id={heading}>Фасування товару</h3>
      <datalist id={catalogList}>{catalog.data?.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</datalist>
      {variants.map((variant, index) => (
        <fieldset className={css.variantEditor} key={variant.key}>
          <legend>{variant.volume ? variant.volume + ' ' + (units.find(([key]) => key === variant.unit)?.[1] ?? '') : `Фасування ${index + 1}`}</legend>
          <label>Об’єм або вага
            <input type="number" min="0.001" max="1000000" step="any"
              required={Boolean(variant.unit) || (variants.length > 1 && variant.isActive)}
              value={variant.volume} onChange={e => update(index, { volume: e.target.value })} />
          </label>
          <label>Одиниця виміру
            <select required={Boolean(variant.volume) || (variants.length > 1 && variant.isActive)}
              value={variant.unit} onChange={e => update(index, { unit: e.target.value as Unit | '' })}>
              <option value="">Оберіть</option>
              {units.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>Ціна, грн
            <input type="number" min="0" max="9999999999.99" step="0.01"
              value={variant.price} onChange={e => update(index, { price: e.target.value })} />
          </label>
          <label>Залишок, шт.
            <input type="number" min="0" max="1000000" step="1"
              value={variant.stock} onChange={e => update(index, { stock: e.target.value })} />
          </label>
          <StockButton key={variant.altegioProductId} id={variant.altegioProductId.trim()}
            disabled={busy || variants.some(v => v.key !== variant.key && v.altegioProductId.trim() === variant.altegioProductId.trim())}
            apply={stock => onStock(variant.key, variant.altegioProductId.trim(), stock)} />
          <div className={css.packCrm}>
          <label>ID товару в Altegio
            <input list={catalogList} pattern="[1-9][0-9]{0,15}" placeholder="Назва або ID товару"
              onFocus={() => setFocusedKey(variant.key)} onBlur={() => setFocusedKey(null)} value={variant.altegioProductId}
              onChange={e => update(index, { altegioProductId: e.target.value.trimStart() })} />
          </label>
          {focusedKey === variant.key && catalog.isFetching && <small role="status">Завантажуємо каталог…</small>}
          {focusedKey === variant.key && catalog.isError && <small role="alert">Каталог недоступний. Можна ввести ID вручну.</small>}
          </div>
          {index > 0 && !variant.id && (
            <button type="button" className={css.button} onClick={() => onChange(variants.filter((_, i) => i !== index))}>Прибрати</button>
          )}
        </fieldset>
      ))}
      <button type="button" className={css.button} disabled={variants.length >= 40}
        onClick={() => onChange([...variants, variantForm(crypto.randomUUID())])}>Додати фасування</button>
    </section>
  );
}

export function VariantExtraFields({ variants, editing, onChange }: VariantFieldsProps) {
  function update(key: string, values: Partial<VariantForm>) {
    onChange(variants.map(row => row.key === key ? { ...row, ...values } : row));
  }

  return (
    <div className={css.variantList}>
      {variants.map((variant, index) => (
        <fieldset className={css.variantEditor} key={variant.key}>
          <legend>{index === 0 ? 'Основне фасування' : `Фасування ${index + 1}`}</legend>
          <label>Стара ціна, грн
            <input type="number" min="0" max="9999999999.99" step="0.01"
              value={variant.oldPrice} onChange={e => update(variant.key, { oldPrice: e.target.value })} />
          </label>
          <label>Артикул
            <input
              required={Boolean(variant.id) || (editing && index === 0)}
              maxLength={100}
              placeholder="Автоматично при збереженні"
              value={variant.sku}
              onChange={e => update(variant.key, { sku: e.target.value })}
            />
          </label>
        </fieldset>
      ))}
    </div>
  );
}
