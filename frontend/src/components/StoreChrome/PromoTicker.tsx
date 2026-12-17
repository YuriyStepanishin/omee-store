import css from './PromoTicker.module.css';

const messages = [
  'Безкоштовна доставка при закупці від 3 000 грн',
  'Подарунки при кожному замовленні',
] as const;

export default function PromoTicker() {
  return (
    <aside className={css.ticker} tabIndex={0} aria-label="Пропозиції магазину">
      <p className={css.staticCopy}>{messages.join(' · ')}</p>
      <div className={css.viewport} aria-hidden="true">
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
    </aside>
  );
}
