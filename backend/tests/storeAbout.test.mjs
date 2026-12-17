import assert from 'node:assert/strict';
import test from 'node:test';
import { contentRepository } from '../src/models/content.js';
import { aboutSchema, bannerSchema } from '../src/validators/content.js';

test('Store About loads contacts and preserves defaults for older records', async () => {
  const repo = contentRepository({
    query: async () => ({ rows: [{ value: {
      heading: 'OMEE', description: 'Професійний догляд', phone: 'unchanged',
    } }] }),
  });
  assert.deepEqual(await repo.readAbout(), {
    heading: 'OMEE', description: 'Професійний догляд', points: [], phone: 'unchanged',
    email: '', instagram: '', address: '', announcement: '',
  });
});

test('saving About merges validated contacts without overwriting unrelated settings', async () => {
  const contacts = { phone: '+380671234567', email: 'shop@example.test', instagram: 'https://example.test/omee', address: 'Хмельницький' };
  const draft = aboutSchema.parse({ heading: ' OMEE ', description: 'Опис', ...contacts });
  assert.deepEqual(draft, { heading: 'OMEE', description: 'Опис', ...contacts });
  assert.equal(aboutSchema.safeParse({ ...draft, email: 'no' }).success, false);
  assert.equal(aboutSchema.safeParse({ ...draft, instagram: 'http://example.test' }).success, false);
  assert.equal(aboutSchema.safeParse({ ...draft, unknown: true }).success, false);
  assert.equal(aboutSchema.safeParse({ heading: 'OMEE', description: 'Опис' }).success, true);
  assert.equal(aboutSchema.safeParse({ ...draft, heading: ' ' }).success, false);
  const repo = contentRepository({
    async query(sql, params) {
      assert.match(sql, /site_settings\.value \|\| \$2::jsonb/);
      assert.deepEqual(JSON.parse(params[1]), draft);
      assert.equal(JSON.parse(params[0]).phone, '');
    },
  });
  await repo.saveAbout(draft);
});

test('banner saves a link to a product without a schema change', async () => {
  const link = '/products/2f146c57-8c94-48d4-9a97-24004fea3f27';
  const banner = bannerSchema.parse({ title: 'Догляд', imageUrl: 'https://example.test/banner.jpg', link });
  const repo = contentRepository({
    async query(_sql, values) {
      assert.equal(values[2], link);
      return { rows: [{ id: 'banner' }] };
    },
  });
  assert.deepEqual(await repo.saveBanner(banner), { id: 'banner' });
});
