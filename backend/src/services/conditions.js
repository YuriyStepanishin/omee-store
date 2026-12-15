export async function readConditions(pool) {
  const {rows} = await pool.query(
    "SELECT key,value FROM site_settings WHERE key IN ('conditions_draft','conditions_current')"
  );
  const values = Object.fromEntries(rows.map(row => [row.key,row.value]));
  const current = values.conditions_current ?? null;
  return {current, draft: values.conditions_draft ?? current};
}

export async function saveConditions(pool, body) {
  const invalid = () => Object.assign(new Error('Перевірте заповнення умов доставки та повернення.'), {status:400});
  if (typeof body?.publish !== 'boolean') throw invalid();
  const draft = {};
  for (const field of ['delivery','pickup','returns']) {
    const value = body[field];
    if (typeof value !== 'string' || value.length > 8000 || value.includes('\0') ||
        (body.publish && !value.trim())) throw invalid();
    draft[field] = value.trim();
  }
  const keys = ['conditions_draft'];
  if (body.publish) keys.push('conditions_current');
  await pool.query(
    'INSERT INTO site_settings(key,value) SELECT name,$2::jsonb FROM unnest($1::text[]) AS t(name) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value',
    [keys,JSON.stringify(draft)]
  );
  return draft;
}
