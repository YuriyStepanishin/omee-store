import { altegioAuthorization, invalidateAltegioAuthorization, usesAltegioOAuth } from './altegioAuth.js';

const baseUrl = 'https://api.alteg.io/api';

function error(status, message) {
  return Object.assign(new Error(message), { status });
}

export function altegioId(value) {
  const id = typeof value === 'number' ? String(value) : value;
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))
    ? id
    : null;
}

export function altegioConfig(env = process.env) {
  const partnerToken = env.ALTEGIO_PARTNER_TOKEN?.trim();
  const userToken = env.ALTEGIO_USER_TOKEN?.trim();
  const locationId = altegioId(env.ALTEGIO_LOCATION_ID?.trim());
  const clientId = env.ALTEGIO_CLIENT_ID?.trim();
  const clientSecret = env.ALTEGIO_CLIENT_SECRET?.trim();
  if (!locationId || Boolean(clientId) !== Boolean(clientSecret) ||
      (!clientId && (!partnerToken || !userToken))) return null;
  const configuredStorageId = env.ALTEGIO_STORAGE_ID?.trim();
  const storageId = altegioId(configuredStorageId);
  if (configuredStorageId && !storageId) return null;
  return { partnerToken, locationId, storageId, ...(clientId ? { clientId, clientSecret } : { userToken }) };
}

export async function checkAltegioConnection(config, productId = null, request = fetch, stockOnly = false) {
  if (!config) throw error(503, 'Налаштуйте доступ до Altegio на сервері.');

  const oauth = usesAltegioOAuth(config);
  async function read(path, version = 1, object = false, retry = true) {
    const auth = await altegioAuthorization(config, request);
    let response;
    try {
      response = await request(`${baseUrl}/v${version}${path}`, {
        headers: {
          Accept: 'application/vnd.api.v2+json',
          Authorization: auth,
          'Content-Type': 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw error(502, 'Altegio не відповідає. Спробуйте ще раз.');
    }
    if (response.status === 401 && oauth) {
      invalidateAltegioAuthorization(config, auth);
      if (retry) return read(path, version, object, false);
    }
    if ([401, 403].includes(response.status))
      throw error(502, 'Altegio відхилив запит. Перевірте токени й права на товари та склад.');
    if (response.status === 404)
      throw error(502, 'Altegio не знайшов ресурс. Перевірте ID філії та товару.');
    if (response.status === 429)
      throw error(503, 'Altegio обмежив частоту запитів. Спробуйте пізніше.');
    if (!response.ok)
      throw error(502, 'Altegio повернув помилку. Спробуйте ще раз.');
    const body = await response.json().catch(() => null);
    if ((object ? !body?.data || typeof body.data !== 'object' || Array.isArray(body.data) : !Array.isArray(body?.data)) ||
        (version === 1 && body.success !== true))
      throw error(502, 'Altegio повернув дані в неочікуваному форматі.');
    return body.data;
  }

  const { locationId, storageId } = config;
  async function listProducts() {
    const catalog = new Map();
    for (let page = 1; ; page++) {
      const rows = oauth
        ? await read(`/locations/${locationId}/products?page=${page}&count=250`)
        : await read(`/locations/${locationId}/products?page=${page}&limit=250`, 2);
      if (!rows.length) return [...catalog.values()];
      const previousSize = catalog.size;
      for (const row of rows) {
        const id = altegioId(oauth ? row?.good_id : row?.id);
        const title = oauth ? row?.title : row?.attributes?.title;
        if (!id || typeof title !== 'string') throw error(502, 'Altegio повернув некоректний товар.');
        catalog.set(id, { id, title });
      }
      if (catalog.size === previousSize) throw error(502, 'Altegio повторив сторінку каталогу.');
    }
  }
  const [products, storages] = await Promise.all([
    stockOnly && productId ? [] : listProducts(),
    stockOnly && storageId ? [{ id: storageId, title: storageId }] : read(`/storages/${locationId}`),
  ]);
  const warehouses = storages.map(storage => ({ id: altegioId(storage?.id), title: storage?.title }));
  if (warehouses.some(({ id, title }) => !id || typeof title !== 'string'))
    throw error(502, 'Altegio повернув некоректний список складів.');
  const warehouse = storageId ? warehouses.find(({ id }) => id === storageId)
    : warehouses.length === 1 ? warehouses[0] : null;
  const result = { locationId, productCount: products.length, warehouses, warehouse: warehouse ?? null };
  result.products = products;
  if (!productId) return result;
  if (!warehouse)
    throw error(409, 'Для перевірки залишку вкажіть ID потрібного складу в ALTEGIO_STORAGE_ID.');

  const product = stockOnly ? { id: productId, title: productId } : result.products.find(item => item.id === productId);
  if (!product) throw error(404, 'Товар із таким ID відсутній у каталозі цієї філії Altegio.');

  if (oauth) {
    const detail = await read(`/locations/${locationId}/products/${productId}`, 1, true);
    if (altegioId(detail.good_id) !== productId || !Array.isArray(detail.actual_amounts))
      throw error(502, 'Altegio повернув некоректний товар або залишки.');
    const entries = detail.actual_amounts.filter(row => altegioId(row?.storage_id) === warehouse.id);
    if (entries.length > 1 || (entries.length && !Number.isFinite(entries[0].amount)))
      throw error(502, 'Altegio повернув некоректний залишок товару.');
    return { ...result, product: { id: productId, title: detail.title || product.title, stock: entries[0]?.amount ?? null } };
  }

  const amounts = await read(`/locations/${locationId}/products/${productId}/storage_amounts`, 2);
  const entries = amounts.filter(row => altegioId(row?.attributes?.storage_id) === warehouse.id);
  const attributes = entries[0]?.attributes;
  if (entries.length > 1 || (attributes && (altegioId(attributes.good_id) !== productId
      || !Number.isFinite(attributes.sale_amount))))
    throw error(502, 'Altegio повернув некоректний залишок товару.');

  return {
    ...result,
    product: { id: productId, title: product.title, stock: attributes?.sale_amount ?? null },
  };
}
