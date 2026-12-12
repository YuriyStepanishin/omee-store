'use client';

import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { useDesktop } from '@/hooks/useDesktop';
import NumberedPagination from './NumberedPagination';
import styles from './Storefront.module.css';

type Props = {
  label: string;
  total: number;
  size: number;
  page: number;
  shown: number;
  busy?: boolean;
  onChange: (page: number) => void;
};

export default function Pagination({ label, total, size, page, shown, busy, onChange }: Props) {
  const desktop = useDesktop();
  if (total <= size) return null;
  if (desktop) return (
    <NumberedPagination label={label} page={page}
      pageCount={Math.ceil(total / size)} onChange={onChange} />
  );
  const remaining = total - shown;
  return (
    <div className={styles.loadMore} role="group" aria-label={label}>
      {remaining > 0 && <button type="button" disabled={busy} onClick={() => onChange(page + 1)}>
        {busy ? 'Завантаження…' : 'Показати ще ' + Math.min(size, remaining) + ' ↓'}
      </button>}
      <span role="status">Показано {shown} із {total}</span>
      <progress aria-label={label} value={shown} max={total} />
    </div>
  );
}

export function ArticleGrid({ children, className, as: Grid = 'div' }: {
  children: ReactNode; className: string; as?: 'ul' | 'div';
}) {
  const desktop = useDesktop();
  const [tablet, setTablet] = useState(false);
  const [page, setPage] = useState(1);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const media = matchMedia('(min-width: 768px)');
    const update = () => setTablet(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const items = Children.toArray(children);
  const size = desktop ? 6 : tablet ? 4 : 2;
  useEffect(() => setPage(1), [size]);
  if (!items.length) return null;
  const current = Math.min(page, Math.ceil(items.length / size));
  return (
    <div ref={top} style={{ scrollMarginTop: 96 }}>
      <Grid className={className}>
        {items.slice(desktop ? (current - 1) * size : 0, current * size)}
      </Grid>
      <Pagination label="Сторінки статей" total={items.length} size={size} page={current}
        shown={Math.min(current * size, items.length)} onChange={next => {
          setPage(next);
          if (desktop) top.current?.scrollIntoView({ block: 'start' });
        }} />
    </div>
  );
}
