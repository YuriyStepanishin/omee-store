import { problem } from './liqpay.js';

const fields = {
  entity: 10, legalName: 200, taxId: 10, address: 300, tradeName: 120,
  site: 220, email: 150, phone: 30, accountEmail: 150, iban: 29,
  bank: 120, activity: 250, kved: 5, mcc: 4, contact: 120,
};
const checks = ['emailVerified', 'channelVerified', 'accountVerified', 'documentsReady', 'activated'];

function validIban(value) {
  if (!/^UA\d{27}$/.test(value)) return false;
  const digits = value.slice(4) + '3010' + value.slice(2, 4);
  return BigInt(digits) % 97n === 1n;
}

// The merchant worksheet is independent of the signing credentials.
export function merchantProfile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw problem('Перевірте форму.');
  const profile = {};
  for (const [key, max] of Object.entries(fields)) {
    let value = input[key] ?? '';
    if (typeof value !== 'string') throw problem('Перевірте формат реквізитів.');
    value = value.trim();
    if (key === 'iban') value = value.replace(/\s/g, '').toUpperCase();
    if (value.length > max || /[\x00-\x1f]/.test(value)) throw problem('Перевірте довжину та формат полів.');
    profile[key] = value;
  }
  for (const key of checks) profile[key] = input[key] === true;
  if (!['fop', 'company'].includes(profile.entity)) throw problem('Виберіть тип продавця.');
  if (profile.taxId && !(profile.entity === 'fop' ? /^\d{10}$/ : /^\d{8}$/).test(profile.taxId))
    throw problem('РНОКПП має містити 10 цифр, ЄДРПОУ юридичної особи — 8.');
  if (profile.iban && !validIban(profile.iban)) throw problem('Перевірте номер і контрольні цифри українського IBAN.');
  if (profile.mcc && !/^\d{4}$/.test(profile.mcc)) throw problem('MCC має містити 4 цифри.');
  if (profile.kved && !/^\d{2}\.\d{2}$/.test(profile.kved)) throw problem('Вкажіть КВЕД у форматі XX.XX.');
  if (profile.phone && !/^\+?\d{10,15}$/.test(profile.phone.replace(/[ ()-]/g,''))) throw problem('Перевірте телефон.');
  for (const email of [profile.email, profile.accountEmail])
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw problem('Перевірте електронну пошту.');
  if (profile.site) {
    let url;
    try { url = new URL(profile.site); } catch { throw problem('Перевірте адресу сайту.'); }
    if (url.protocol !== 'https:' || url.username || url.password) throw problem('Вкажіть HTTPS-адресу сайту без облікових даних.');
  }
  return profile;
}
