'use client';

import { useState } from 'react';
import css from './PromoTicker.module.css';

const messages = [
  'Безкоштовна доставка при закупці від 3 000 грн',
  'Подарунки при кожному замовленні',
] as const;

export default function PromoTicker() {
  const [paused, setPaused] = useState(false);
  return (
    <aside className={css.ticker} data-paused={paused} aria-label="Пропозиції магазину">
      <p className={css.staticCopy}>{messages.join(' · ')}</p>
      <div className={css.viewport} data-paused={paused} aria-hidden="true">
        <div className={css.track}>
          {[0, 1].map(copy => (
            <span className={css.segment} key={copy}>
              {[0, 1, 2].map(repeat => (
                <span className={css.pair} key={repeat}>
                  {messages.map(message => <span key={message}>{message}</span>)}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
      <button
        className={css.control}
        type="button"
        aria-label={paused ? 'Відновити рух стрічки' : 'Призупинити рух стрічки'}
        onClick={() => setPaused(value => !value)}
      >
        <span aria-hidden="true">{paused ? '▶' : '❚❚'}</span>
      </button>
    </aside>
  );
}
