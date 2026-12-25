// Keep the display identical in Node.js SSR and every browser. Ukrainian
// ICU/CLDR versions disagree on the currency symbol ("₴" vs "грн").
const decimal = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: true,
});

export function formatMoney(value: number | string): string {
  const amount = Number(value);
  return decimal.formatToParts(amount).map(part => {
    if (part.type === 'group') return '\u00a0';
    if (part.type === 'decimal') return ',';
    return part.value;
  }).join('') + '\u00a0грн';
}
