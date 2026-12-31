'use client';

import { useEffect, useRef, useState } from 'react';
import type { MediaItem } from '@/types/store';
import Pagination from '../Storefront/Pagination';
import { useDesktop } from '@/hooks/useDesktop';
import MediaCredit from '../MediaCredit/MediaCredit';
import MediaPreview, { instagramPost } from './MediaPreview';
import css from './MediaGrid.module.css';

// Published Instagram embeds do not expose the photo dimensions to the parent page.
const photoRatios: Record<string, number> = {
  DfIcHaIHH0N: 3 / 4,
  DfAH9vmjvrW: 1,
  De3kkR3O3x5: 194 / 240,
};

export default function MediaGrid({ items }: { items: MediaItem[] }) {
  const desktop = useDesktop();
  const grid = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [columns, setColumns] = useState(6);
  const [zoom, setZoom] = useState<string | null>(null);
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setColumns(getComputedStyle(el).gridTemplateColumns.split(' ').length);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [items.length]);
  useEffect(() => {
    setPage(1);
    setZoom(null);
  }, [columns]);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest('[data-expanded="true"]'))
        setZoom(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setZoom(null);
    }
    function frameFocus() {
      requestAnimationFrame(() => {
        const frame = document.activeElement;
        if (frame instanceof HTMLIFrameElement && grid.current?.contains(frame))
          setZoom(
            frame.closest<HTMLElement>('[data-video]')?.dataset.video ?? null
          );
      });
    }
    window.addEventListener('blur', frameFocus);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('blur', frameFocus);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  if (!items.length) return null;
  const size = columns * 2;
  const count = Math.ceil(items.length / size);
  const current = Math.min(page, count);
  return (
    <>
      <div className={css.grid} ref={grid}>
        {items.slice(desktop ? (current - 1) * size : 0, current * size).map((item, i) => {
          const post = instagramPost(item.url);
          const ratio = post && photoRatios[post.url.split('/').at(-2) ?? ''];
          const video = item.type === 'video' || post?.kind === 'reel';
          const expanded = zoom === item.id;
          const origin =
            i % columns === 0
              ? 'left'
              : i % columns === columns - 1
                ? 'right'
                : 'center';
          return (
            <div key={item.id} className={css.cell}>
              <div
                className={css.tile}
                data-video={video ? item.id : undefined}
                data-expanded={expanded}
                style={{ transformOrigin: origin + ' center' }}
                onPlayCapture={() => setZoom(item.id)}
              >
                {post ? (
                  <>
                    {post.kind === 'p' && item.cover ? (
                      <img className={css.photo} src={item.cover} alt={item.title} loading="lazy" />
                    ) : (
                    <div className={post.kind === 'p' ? css.photoWindow : undefined}
                      style={ratio ? { aspectRatio: ratio } : undefined}>
                    <iframe
                      src={post.url + 'embed/'}
                      loading="lazy"
                      title={item.title}
                      scrolling="no"
                      data-kind={post.kind}
                      allowFullScreen
                      allow="encrypted-media"
                    />
                    </div>
                    )}
                    <a
                      href={post.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={item.title + ' — відкрити в Instagram'}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <rect x="3" y="3" width="18" height="18" rx="5" />
                        <circle cx="12" cy="12" r="4" />
                        <circle
                          cx="17.5"
                          cy="6.5"
                          r="1"
                          fill="currentColor"
                          stroke="none"
                        />
                      </svg>
                      Instagram
                    </a>
                  </>
                ) : (
                  <MediaPreview item={item} className={css.media} />
                )}
                {video && (
                  <button
                    type="button"
                    aria-pressed={expanded}
                    aria-label={
                      expanded ? 'Зменшити відео' : 'Збільшити відео в 1,5 раза'
                    }
                    onClick={() => setZoom(expanded ? null : item.id)}
                  >
                    <span className={css.desktopIcon} aria-hidden="true">⤢ </span>
                    <svg className={css.zoomIcon} width="18" height="18" viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"
                      strokeLinejoin="round" aria-hidden="true">
                      <path vectorEffect="non-scaling-stroke" d={expanded
                        ? 'M21 3l-7 7m0-6v6h6M3 21l7-7m-6 0h6v6'
                        : 'M3 21L21 3M14 3h7v7M3 14v7h7'} />
                    </svg>
                  </button>
                )}
              </div>
              {!post && <MediaCredit item={item} />}
            </div>
          );
        })}
      </div>
      <Pagination
        page={current}
        total={items.length} size={size} shown={Math.min(current * size, items.length)}
        label="Сторінки фото та відео"
        onChange={n => {
          setZoom(null);
          setPage(n);
          if (desktop) grid.current?.scrollIntoView({ block: 'start' });
        }}
      />
    </>
  );
}
