import { setTimeout as delay } from 'node:timers/promises';

// Only address directories: these requests do not create shipments.
const fail = (message, status = 503) =>
  Object.assign(new Error(message), { status });
const list = value => (Array.isArray(value) ? value : value ? [value] : []);
const ua = value => (typeof value === 'string' ? value : value?.ua || '');
export function createDeliveryService({
  env = process.env,
  fetcher = fetch,
} = {}) {
  const cache = new Map();
  const novaPoshtaWarehouses = new Map();
  const pendingNovaPoshtaWarehouses = new Map();
  const novaPoshtaKey = env.NOVA_POSHTA_API_KEY?.trim();
  async function request(url, options = {}) {
    try {
      const response = await fetcher(url, {
        ...options,
        signal: options.signal ?? AbortSignal.timeout(10000),
      });
      if (response.status === 429) throw fail('Довідник тимчасово обмежив запити.', 429);
      if (!response.ok) throw new Error('upstream');
      return await response.json();
    } catch (error) {
      if (error.status === 429) throw error;
      throw fail(
        'Довідник перевізника тимчасово недоступний. Введіть адресу вручну.'
      );
    }
  }
  async function np(method, properties, signal) {
    const data = await request('https://api.novaposhta.ua/v2.0/json/', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey: novaPoshtaKey,
        modelName: 'Address',
        calledMethod: method,
        methodProperties: properties,
      }),
    });
    if (!data.success || !Array.isArray(data.data)) {
      if (list(data.errors).some(error => /too? many requests/i.test(String(error)))) {
        throw fail('Довідник Нової пошти тимчасово обмежив запити.', 429);
      }
      const codes = list(data.errorCodes).filter(code => /^\d{4,10}$/.test(String(code)));
      console.warn('Nova Poshta directory request failed:', method, properties.Page, codes.join(', ') || 'no error code');
      throw fail(
        'Довідник Нової пошти тимчасово недоступний. Введіть адресу вручну.'
      );
    }
    const total = data.info?.totalCount;
    return { rows: data.data, total: total == null || total === '' ? NaN : Number(total) };
  }
  async function retryNovaPoshta(method, properties, signal) {
    for (const wait of [0, 700, 1500, 2600]) {
      if (wait) {
        try { await delay(wait, undefined, { signal }); }
        catch { break; }
      }
      try { return await np(method, properties, signal); }
      catch (error) { if (error.status !== 429) throw error; }
    }
    throw fail('Довідник Нової пошти тимчасово недоступний. Введіть адресу вручну.');
  }
  async function loadNovaPoshtaWarehouses(cityRef) {
    const signal = AbortSignal.timeout(10000);
    const points = new Map();
    const limit = 500;
    let received = 0;
    let complete = false;
    for (let page = 1; page <= 20; page++) {
      const { rows, total } = await retryNovaPoshta('getWarehouses', {
        CityRef: cityRef,
        FindByString: '',
        Limit: String(limit),
        Page: String(page),
        WarehouseStatus: 'Working',
      }, signal);
      for (const row of rows) {
        if (!row.Ref || !row.Description || row.WarehouseStatus === 'Closed' ||
            (row.CityRef && row.CityRef.toLowerCase() !== cityRef.toLowerCase())) continue;
        points.set(row.Ref, {
          id: row.Ref,
          city: row.CityDescription,
          label: row.Description,
          number: String(row.Number ?? ''),
          locker: /postomat|locker/i.test(row.CategoryOfWarehouse ?? '') || /поштомат/i.test(row.Description),
        });
      }
      received += rows.length;
      if (Number.isFinite(total) ? received >= total : rows.length < limit) {
        complete = true;
        break;
      }
      if (!rows.length) break;
    }
    if (!complete) throw fail('Не вдалося завантажити повний довідник Нової пошти. Спробуйте ще раз.');
    const value = [...points.values()];
    if (novaPoshtaWarehouses.size >= 50) novaPoshtaWarehouses.delete(novaPoshtaWarehouses.keys().next().value);
    novaPoshtaWarehouses.set(cityRef, { until: Date.now() + 300000, points: value });
    return value;
  }
  function getNovaPoshtaWarehouses(cityRef) {
    const cached = novaPoshtaWarehouses.get(cityRef);
    if (cached?.until > Date.now()) return cached.points;
    if (!pendingNovaPoshtaWarehouses.has(cityRef)) {
      pendingNovaPoshtaWarehouses.set(cityRef, loadNovaPoshtaWarehouses(cityRef)
        .finally(() => pendingNovaPoshtaWarehouses.delete(cityRef)));
    }
    return pendingNovaPoshtaWarehouses.get(cityRef);
  }
  async function meest(city, type) {
    const data = await request(
      'https://publicapi.meest.com/branches?' +
        new URLSearchParams({
          city,
          lang: 'ua',
          viewdata: 'full',
          ...(type
            ? {
                type:
                  type === 'locker'
                    ? 'poshtomat'
                    : 'minibranch,mainbranch,cargobranch,internationalcargobranch',
              }
            : {}),
        })
    );
    if (Number(data.status) !== 1 || !Array.isArray(data.result))
      throw fail('Meest не надав довідник. Введіть адресу вручну.');
    return data.result;
  }
  return {
    async checkWarehouse(cityRef,pointRef,locker) {
      if (!novaPoshtaKey) throw fail('Не налаштовано ключ Нової пошти.');
      const points=await getNovaPoshtaWarehouses(cityRef);
      if(!points.some(p=>p.id===pointRef && p.locker===locker))
        throw fail('Перевірте місто та пункт Нової пошти.',409);
    },
    async verifyNovaPoshta({cityRef,pointRef,type},customer) {
      if (!novaPoshtaKey) throw fail('Довідник недоступний. Введіть адресу вручну.');
      const points = await getNovaPoshtaWarehouses(cityRef);
      const point = points.find(p => p.id === pointRef);
      if (!point || point.locker !== (type === 'locker') ||
          point.label.slice(0,300).trim() !== customer.address.trim() ||
          (point.city && !customer.city.startsWith(point.city + ',') && customer.city !== point.city)) {
        throw fail('Пункт Нової пошти змінився або не відповідає адресі. Оберіть його повторно.',409);
      }
    },
    status: () => ({
      nova_poshta: { configured: Boolean(novaPoshtaKey) },
      meest: { configured: true },
    }),
    async lookup({
      carrier,
      kind,
      q = '',
      cityRef = '',
      type = 'branch',
    }) {
      if (
        !['nova_poshta', 'meest'].includes(carrier) ||
        !['cities', 'points'].includes(kind) ||
        !['branch', 'locker'].includes(type)
      )
        throw fail('Некоректні параметри доставки.', 400);
      for (const v of [q, cityRef])
        if (typeof v !== 'string' || v.length > 120)
          throw fail('Некоректний пошуковий запит.', 400);
      if (carrier === 'nova_poshta' && !novaPoshtaKey)
        throw fail(
          'Довідник цього перевізника ще не налаштований. Введіть адресу вручну.'
        );
      if (kind === 'cities' && q.trim().length < 2) return [];
      if (kind === 'points' && !cityRef)
        throw fail('Спочатку оберіть населений пункт.', 400);
      const key = JSON.stringify([carrier, kind, q, cityRef, type]);
      const hit = cache.get(key);
      if (hit && hit.until > Date.now()) return hit.value;
      let value;
      if (carrier === 'nova_poshta') {
        const signal = AbortSignal.timeout(10000);
        if (kind === 'cities')
          value = (
            await retryNovaPoshta('getCities', { FindByString: q, Limit: '30', Page: '1' }, signal)
          ).rows.filter(r => r.Ref && r.Description).map(r => ({
            id: r.Ref,
            label: [
              r.Description,
              r.AreaDescription,
              r.SettlementTypeDescription,
            ]
              .filter(Boolean)
              .join(', '),
          }));
        else {
          const points = await getNovaPoshtaWarehouses(cityRef);
          const term = q.trim().toLocaleLowerCase('uk');
          const number = /^(?:№\s*)?(\d+)$/.exec(term)?.[1];
          value = points.filter(point => point.locker === (type === 'locker') && (
            !term || (number && point.number ? point.number === number : point.label.toLocaleLowerCase('uk').includes(term))
          )).map(({ id, label }) => ({ id, label }));
        }
      } else {
        const rows = await meest(
          kind === 'cities' ? q : cityRef,
          kind === 'points' ? type : undefined
        );
        value =
          kind === 'cities'
            ? [
                ...new Map(
                  rows.map(r => [
                    r.city_id,
                    {
                      id: r.city_id,
                      label: [ua(r.city), ua(r.region), ua(r.district)]
                        .filter(Boolean)
                        .join(', '),
                    },
                  ])
                ).values(),
              ]
            : rows.map(r => {
                const number = r.num_showcase || r.num;
                const place = type === 'locker' ? 'Поштомат' : 'Відділення';
                return {
                  id: r.br_id || r.num,
                  label: [number ? `${place} №${number}` : place, ua(r.street), r.street_number]
                    .filter(Boolean)
                    .join(', '),
                };
              });
      }
      value = value
        .filter(r => r.id && r.label)
        .filter(
          r =>
            kind === 'cities' || carrier === 'nova_poshta' ||
            !q ||
            r.label.toLocaleLowerCase('uk').includes(q.toLocaleLowerCase('uk'))
        )
        .slice(0, carrier === 'nova_poshta' && kind === 'points' ? undefined : 100)
        .map(r => ({ ...r, id: String(r.id) }));
      if (cache.size >= 200) cache.delete(cache.keys().next().value);
      cache.set(key, { until: Date.now() + 300000, value });
      return value;
    },
  };
}
