import { pageNumbers } from '@/utils/pagination';
import styles from './Storefront.module.css';

export default function NumberedPagination({
  page,
  pageCount,
  label,
  onChange,
}: {
  page: number;
  pageCount: number;
  label: string;
  onChange: (page: number) => void;
}) {
  if (pageCount < 2) return null;
  return (
    <nav className={styles['numbered-pagination']} aria-label={label}>
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>← Назад</button>
      {pageNumbers(page, pageCount).map((number, index) =>
        number === 'gap' ? (
          <span key={`gap-${index}`} aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={number}
            type="button"
            aria-label={`Сторінка ${number}`}
            aria-current={number === page ? 'page' : undefined}
            onClick={() => onChange(number)}
          >
            {number}
          </button>
        )
      )}
      <button type="button" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>Далі →</button>
    </nav>
  );
}
