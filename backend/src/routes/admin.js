import {trackingForOrder} from '../services/novaTracking.js';
import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { getPool } from '../config/db.js';
import { validate, validateId } from '../validators/catalog.js';
import {
  orderListSchema,
  orderUpdateSchema,
  orderStatusUpdateSchema,
  orderDeleteSchema,
  articleSchema,
} from '../validators/admin.js';
import { adminOrders } from '../models/adminOrders.js';
import { overviewSql } from '../models/adminOverview.js';
import { adminArticles } from '../models/adminArticles.js';
import { canonicalProduct } from '../models/productVariants.js';
import { mailConfigured } from '../services/mail.js';
import { altegioConfig, altegioId, checkAltegioConnection } from '../services/altegio.js';
import {novaApi,senders,parcel,shipment,processShipment} from '../services/novaShipment.js';
export function adminRoutes(config,directory) {
  const router = Router();
  router.use(
    ['/admin/orders', '/admin/articles', '/admin/content/banners', '/admin/overview', '/admin/customers', '/admin/settings'],
    requireRole(config, 'ADMIN')
  );
  router.use(
    ['/admin/orders', '/admin/articles', '/admin/content/banners', '/admin/overview', '/admin/customers', '/admin/settings'],
    (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      if (config.mode !== 'postgres')
        return res
          .status(503)
          .json({ message: 'Керування потребує підключення до PostgreSQL.' });
      next();
    }
  );
  const orders = () => adminOrders(getPool(config.databaseUrl));
  router.get('/admin/orders/:id/nova/tracking',async(req,res)=>res.json(await trackingForOrder(getPool(config.databaseUrl),validateId(req.params.id))));
  router.get('/admin/orders/:id/nova/senders',async(req,res)=>{
    validateId(req.params.id);
    const {rows}=await getPool(config.databaseUrl).query(
      "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='orders' AND column_name='np_state') AS ready"
    );
    res.json({ready:rows[0].ready,senders:await senders(novaApi())});
  });
  for(const [action,schema] of [['quote',parcel],['issue',shipment]]){
    router.post('/admin/orders/:id/nova/'+action,async(req,res)=>{
      if(!req.is('application/json')||req.get('sec-fetch-site')==='cross-site')return res.sendStatus(403);
      res.json(await processShipment(getPool(config.databaseUrl),directory,
        validateId(req.params.id),validate(schema,req.body)));
    });
  }
  router.get('/admin/overview', async (req, res) => {
    const { rows } = await getPool(config.databaseUrl).query(overviewSql);
    res.json(rows[0]);
  });
  router.get('/admin/customers', async (req, res) => {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) return res.status(400).json({message:'Некоректна сторінка.'});
    const pool = getPool(config.databaseUrl);
    const { rows } = await pool.query("SELECT u.id,u.name,u.email,u.phone,u.created_at,COALESCE(l.points,0)::integer AS loyalty_points FROM users u LEFT JOIN LATERAL (SELECT SUM(ROUND(o.total*0.05)) AS points FROM orders o WHERE o.user_id=u.id AND o.status='DELIVERED' AND o.payment_status='PAID') l ON true WHERE u.role='CUSTOMER' ORDER BY u.created_at DESC,u.id LIMIT 50 OFFSET $1", [(page-1)*50]);
    res.json({items:rows});
  });
  router.get('/admin/settings', (req, res) => res.json({
    emailRecoveryConfigured: mailConfigured(config),
    altegioConfigured: Boolean(altegioConfig()),
  }));
  router.get('/admin/settings/altegio/variants', async (req,res) => {
    const {rows}=await getPool(config.databaseUrl).query(`
      SELECT v.id, v.altegio_product_id::text AS "crmId", p.name, v.sku,
        concat_ws(' ',v.volume_value::numeric::float8,v.volume_unit) AS packaging,
        v.stock, (p.is_active AND c.is_active AND v.is_active) AS published,
        EXISTS(SELECT 1 FROM order_items i JOIN orders o ON o.id=i.order_id
          WHERE i.product_id=v.source_product_id AND o.status NOT IN ('CANCELED','DELIVERED')) AS reserved
      FROM product_variants v JOIN products p ON p.id=v.product_id
      JOIN categories c ON c.id=p.category_id WHERE ${canonicalProduct}
      ORDER BY published DESC,p.name,v.sku,v.id`);
    res.json(rows);
  });
  router.get('/admin/settings/altegio', async (req, res) => {
    const productId = altegioId(req.query.productId);
    if (req.query.productId !== undefined && !productId)
      return res.status(400).json({ message: 'Вкажіть числовий ID товару в Altegio.' });
    res.json(await checkAltegioConnection(altegioConfig(), productId, fetch, req.query.stockOnly === '1'));
  });
  const articles = () => adminArticles(getPool(config.databaseUrl));
  router.post('/admin/settings/altegio/:id/sync', async (req, res) => {
    if (!req.is('application/json') || req.get('sec-fetch-site') === 'cross-site') return res.sendStatus(403);
    const {variantId, expectedStock, expectedRemote} = req.body ?? {};
    const id = altegioId(req.params.id);
    if (!id) return res.status(400).json({ message: 'Некоректний ID Altegio.' });
    const pool = getPool(config.databaseUrl);
    const { rows: [variant] } = await pool.query(
      'SELECT id, source_product_id, stock FROM product_variants WHERE altegio_product_id=$1', [id]);
    if (!variant) return res.status(409).json({ message: 'Спочатку збережіть цей ID у фасуванні OMEE.' });
    if (variant.id !== variantId || variant.stock !== expectedStock)
      return res.status(409).json({message:'Фасування або залишок OMEE змінився. Оновіть дані.'});
    const { product } = await checkAltegioConnection(altegioConfig(), id, fetch, true);
    if (product.stock !== expectedRemote)
      return res.status(409).json({message:'Залишок Altegio змінився. Перевірте його ще раз.'});
    if (!Number.isSafeInteger(product.stock) || product.stock < 0 || product.stock > 1000000)
      return res.status(409).json({ message: 'Altegio не повернув допустимий залишок у штуках.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM products WHERE id=$1 FOR UPDATE', [variant.source_product_id]);
      const updated = await client.query(`UPDATE product_variants SET stock=$1,updated_at=now()
        WHERE source_product_id=$2 AND altegio_product_id=$3 AND stock=$4 AND id=$5
        AND NOT EXISTS (SELECT 1 FROM order_items i JOIN orders o ON o.id=i.order_id
          WHERE i.product_id=$2 AND o.status NOT IN ('CANCELED','DELIVERED'))`,
        [product.stock, variant.source_product_id, id, variant.stock, variantId]);
      if (!updated.rowCount) throw Object.assign(new Error('Є відкрите замовлення або фасування змінилось. Перевірте залишок.'), {status:409});
      await client.query('UPDATE products SET stock=$1 WHERE id=$2', [product.stock, variant.source_product_id]);
      await client.query('COMMIT');
      res.json({ id, stock: product.stock });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  });
  router.get('/admin/orders', async (req, res) =>
    res.json(await orders().list(validate(orderListSchema, req.query)))
  );
  router.get('/admin/orders/:id', async (req, res) =>
    res.json(await orders().detail(validateId(req.params.id)))
  );
  router.patch('/admin/orders/:id/status', async (req, res) => {
    if (!req.is('application/json') || req.get('sec-fetch-site') === 'cross-site') return res.sendStatus(403);
    await orders().update(validateId(req.params.id), validate(orderStatusUpdateSchema, req.body), { statusOnly: true });
    res.status(204).end();
  });
  router.put('/admin/orders/:id', async (req, res) => {
    await orders().update(
      validateId(req.params.id),
      validate(orderUpdateSchema, req.body)
    );
    res.status(204).end();
  });
  router.delete('/admin/orders/:id', async (req, res) => {
    const { expectedUpdatedAt } = validate(orderDeleteSchema, req.query);
    await orders().remove(validateId(req.params.id), expectedUpdatedAt);
    res.status(204).end();
  });
  router.get('/admin/articles', async (req, res) =>
    res.json(await articles().list())
  );
  router.get('/admin/articles/:id', async (req, res) =>
    res.json(await articles().detail(validateId(req.params.id)))
  );
  router.post('/admin/articles', async (req, res) =>
    res
      .status(201)
      .json(await articles().save(validate(articleSchema, req.body)))
  );
  router.put('/admin/articles/:id', async (req, res) =>
    res.json(
      await articles().save(
        validate(articleSchema, req.body),
        validateId(req.params.id)
      )
    )
  );
  router.patch('/admin/articles/:id/publication', async (req, res) => {
    const status = req.body?.status;
    if (status !== 'draft' && status !== 'published')
      return res.status(400).json({ message: 'Оберіть статус публікації.' });
    res.json(await articles().setPublication(validateId(req.params.id), status));
  });
  router.delete('/admin/articles/:id', async (req, res) => {
    await articles().remove(validateId(req.params.id));
    res.status(204).end();
  });
  router.delete('/admin/content/banners/:id', async (req, res) => {
    const { rowCount } = await getPool(config.databaseUrl).query(
      'DELETE FROM banners WHERE id=$1',
      [validateId(req.params.id)]
    );
    if (!rowCount)
      return res.status(404).json({ message: 'Банер не знайдено.' });
    res.status(204).end();
  });
  return router;
}
