const tokenUrl = 'https://api.alteg.io/oauth/token';
const tokens = new Map();

export function usesAltegioOAuth(config) {
  return Boolean(config?.clientId && config?.clientSecret);
}

export async function altegioAuthorization(config, request = fetch) {
  if (!usesAltegioOAuth(config))
    return `Bearer ${config.partnerToken}, User ${config.userToken}`;

  // Server-local cache. Share in-flight requests; instances may renew independently.
  const key = config.clientId + ':' + config.locationId;
  let state = tokens.get(key);
  if (state?.secret !== config.clientSecret) {
    state = { secret: config.clientSecret };
    tokens.set(key, state);
  }
  if (!state.token || state.expiresAt <= Date.now()) {
    state.pending ??= (async () => {
      const startedAt = Date.now();
      const response = await request(tokenUrl, {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64'),
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({grant_type: 'client_credentials', location_id: config.locationId,
          resource: 'https://api.alteg.io'}),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('Altegio OAuth не підтвердив доступ (HTTP ' + response.status + ').');
      const body = await response.json();
      if (typeof body.access_token !== 'string' || !/^[\w.~+\/-]+=*$/.test(body.access_token) ||
          !Number.isFinite(body.expires_in) || body.expires_in < 10)
        throw new Error('Altegio OAuth повернув некоректний токен.');
      state.token = body.access_token;
      state.expiresAt = startedAt + (body.expires_in - Math.min(60, body.expires_in / 4)) * 1000;
    })().catch(() => {
      throw Object.assign(new Error('Не вдалося отримати доступ OAuth до Altegio.'), { status: 502, code: 'upstream' });
    }).finally(() => { state.pending = null; });
    await state.pending;
  }
  return `Bearer ${state.token}`;
}

export function invalidateAltegioAuthorization(config, header) {
  if (!usesAltegioOAuth(config)) return;
  const state = tokens.get(config.clientId + ':' + config.locationId);
  if (state?.secret === config.clientSecret && header === `Bearer ${state.token}`)
    state.expiresAt = 0;
}
