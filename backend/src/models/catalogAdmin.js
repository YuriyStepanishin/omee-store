import {canonicalProduct, primaryVariant, replaceProductImages, saveProductVariants, variantJson} from './productVariants.js';
import {catalogDictionaries} from './catalogDictionaries.js';
import {catalogDetails} from './catalogDetails.js';
import {LINE_LABELS} from './productAudience.js';
const notFound=()=>Object.assign(new Error('Запис не знайдено.'),{status:404});
export function catalogRepository(pool){
 const mapProduct=row=>{
  const details=catalogDetails({...row,category:row.categoryName});
  return {...row,coverImage:row.characteristics?.sourceCoverImage ?? null,sharedImages:row.characteristics?.sourceSharedImages ?? [],audience:details.audience,brand:details.brand,description:details.description,
   characteristics:{...row.characteristics,...details.characteristics},price:Number(row.price),
   oldPrice:row.oldPrice===null?null:Number(row.oldPrice),variants:(row.variants||[]).map(v=>({...v,price:Number(v.price),oldPrice:v.oldPrice===null?null:Number(v.oldPrice),volume:v.volume===null?null:Number(v.volume)}))};
 };
 const productSelect=`SELECT p.id,p.category_id AS "categoryId",p.name,p.slug,p.description,p.price,p.old_price AS "oldPrice",p.stock,p.sku,p.is_active AS "isActive",p.characteristics,p.badges,c.name AS "categoryName",c.slug AS "categorySlug",p.brand_id AS "brandId",b.name AS "brandName",COALESCE((SELECT json_agg(i.image_url ORDER BY i.sort_order,i.id) FROM product_images i WHERE i.product_id=p.id),'[]'::json) AS images,${variantJson()} AS variants FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id`;
 return {
  async categories(admin=false){return catalogDictionaries(pool).list('categories',admin);},
  async saveCategory(data,id){return catalogDictionaries(pool).save('categories',data,id);},
  async archiveCategory(id){return catalogDictionaries(pool).archive('categories',id);},
  async products(query, admin = false) {
    const params = [];
    const where = [canonicalProduct];
    if (!admin) where.push('p.is_active AND c.is_active');
    if (query.q) {
      params.push('%' + query.q.replace(/[\\%_]/g, '\\$&') + '%');
      const search = '$' + params.length;
      where.push(`(p.name ILIKE ${search} OR p.sku ILIKE ${search} OR EXISTS (
        SELECT 1 FROM product_variants v WHERE v.product_id=p.id AND (v.sku ILIKE ${search} OR v.altegio_product_id::text ILIKE ${search})
      ))`);
    }
    if (query.category) {
      params.push(query.category);
      where.push(`p.category_id=$${params.length}`);
    }
    if (admin && query.brand) {
      params.push(query.brand);
      where.push(`p.brand_id=$${params.length}`);
    }
    if (admin && query.status) {
      params.push(query.status === 'published');
      where.push(`p.is_active=$${params.length}`);
    }
    const filter = ' WHERE ' + where.join(' AND ');
    const count = await pool.query(
      'SELECT count(*) AS count FROM products p JOIN categories c ON c.id=p.category_id' + filter,
      params
    );
    const sort = {newest:'p.created_at DESC,p.id',price_asc:'p.price,p.id',price_desc:'p.price DESC,p.id',name:'p.name,p.id'}[query.sort];
    const values = [...params, query.limit, (query.page - 1) * query.limit];
    const { rows } = await pool.query(
      productSelect + filter + ` ORDER BY ${sort} LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values
    );
    return {items:rows.map(mapProduct),total:Number(count.rows[0].count),page:query.page,limit:query.limit};
  },
  async product(id,admin=false){const {rows}=await pool.query(productSelect+' WHERE p.id=$1 AND '+canonicalProduct+(admin?'':' AND p.is_active AND c.is_active'),[id]);if(!rows[0])throw notFound();return mapProduct(rows[0]);},
  async saveProduct(data,id){const client=await pool.connect();try{await client.query('BEGIN');
const category=(await client.query('SELECT id,name,slug FROM categories WHERE id=$1',[data.categoryId])).rows[0];
if(!category||/^(import|brand)-/.test(category.slug||''))throw Object.assign(new Error('Оберіть категорію товару, а не бренд.'),{status:400});
let preserved={};let existingBrandId=null;
if(id){const current=(await client.query('SELECT characteristics,brand_id FROM products p WHERE id=$1 AND '+canonicalProduct+' FOR UPDATE',[id])).rows[0];if(!current)throw notFound();existingBrandId=current.brand_id||null;preserved=Object.fromEntries(Object.entries(current.characteristics||{}).filter(([key,value])=>key==='Лінійка'||key==='audience'||key.startsWith('source')||value&&typeof value==='object'));}
const editable=Object.fromEntries(Object.entries(data.characteristics).filter(([key])=>!key.startsWith('source')));
const characteristics={...preserved,...editable,sourceFieldsOverridden:true};
if(data.coverImage !== undefined) characteristics.sourceCoverImage = data.coverImage;
if(data.sharedImages !== undefined) characteristics.sourceSharedImages = data.sharedImages;
if(data.audience) characteristics['Лінійка']=LINE_LABELS[data.audience];
if(category.name)characteristics.group=category.name;
const brandId=data.brandId===undefined?existingBrandId:data.brandId;
if(brandId){const brand=(await client.query("SELECT id,name FROM brands WHERE id=$1",[brandId])).rows[0];if(!brand)throw Object.assign(new Error('Оберіть бренд із довідника.'),{status:400});characteristics.brand=brand.name;delete characteristics.brandId;delete characteristics['Бренд'];delete characteristics.Brand;}
const existing = id && data.variants
  ? (await client.query('SELECT id,product_id,source_product_id FROM product_variants WHERE product_id=$1', [id])).rows
  : [];
const primary = primaryVariant(data.variants, existing);
const base = primary ?? data;
const values=[data.categoryId,data.name,data.slug,data.description,base.price,base.oldPrice,base.stock,base.sku,data.isActive,JSON.stringify(characteristics),brandId,JSON.stringify(data.badges)];const sql=id?'UPDATE products SET category_id=$1,name=$2,slug=$3,description=$4,price=$5,old_price=$6,stock=$7,sku=$8,is_active=$9,characteristics=$10,brand_id=$11,badges=$12 WHERE id=$13 RETURNING id':'INSERT INTO products(category_id,name,slug,description,price,old_price,stock,sku,is_active,characteristics,brand_id,badges) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id';if(id)values.push(id);const {rows}=await client.query(sql,values);if(!rows[0])throw notFound();const productId=rows[0].id;
if (primary) await saveProductVariants(client, productId, data, primary, existing);
else await client.query(`INSERT INTO product_variants(product_id,source_product_id,price,old_price,stock,sku,is_active) VALUES($1,$1,$2,$3,$4,$5,$6)
ON CONFLICT(source_product_id) DO UPDATE SET price=EXCLUDED.price,old_price=EXCLUDED.old_price,stock=EXCLUDED.stock,sku=EXCLUDED.sku,updated_at=now()`,[productId,data.price,data.oldPrice,data.stock,data.sku,true]);
await replaceProductImages(client,productId,primary?.images ?? data.images);await client.query('COMMIT');return {id:productId};}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}},
  async saveAudience(id,audience){const result=await pool.query("UPDATE products SET characteristics=jsonb_set(COALESCE(characteristics,'{}'::jsonb),'{Лінійка}',to_jsonb($1::text)) WHERE id=$2 RETURNING id",[LINE_LABELS[audience],id]);if(!result.rowCount)throw notFound();return result.rows[0];},
  async setVariantPublication(id, isActive, variantId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const product = await client.query('SELECT is_active FROM products WHERE id=$1 FOR UPDATE', [id]);
      if (!product.rowCount) throw notFound();
      const {rows} = await client.query('SELECT id,volume_value,volume_unit,is_active FROM product_variants WHERE product_id=$1 FOR UPDATE', [id]);
      const sized = rows.filter(row => row.volume_value !== null);
      const eligible = sized.length ? sized : rows;
      if (variantId && !eligible.some(row => row.id === variantId)) throw notFound();
      const changed = variantId ? [variantId] : eligible.map(row => row.id);
      const active = rows.filter(row => changed.includes(row.id) ? isActive : product.rows[0].is_active && row.is_active);
      const sizes = active.map(row => Number(row.volume_value) * (['l','kg'].includes(row.volume_unit) ? 1000 : 1) + ':' + (['kg','g'].includes(row.volume_unit) ? 'g' : 'ml'));
      if (new Set(sizes).size !== sizes.length) throw Object.assign(new Error('У товарі є фасування з однаковим об’ємом або вагою.'), {status:409});
      const activeIds = active.map(row => row.id);
      await client.query('UPDATE product_variants SET is_active=(id=ANY($2::uuid[])),updated_at=now() WHERE product_id=$1 AND is_active IS DISTINCT FROM (id=ANY($2::uuid[]))', [id,activeIds]);
      const published = rows.length ? activeIds.length > 0 : isActive;
      await client.query('UPDATE products SET is_active=$2 WHERE id=$1', [id,published]);
      await client.query('COMMIT');
      return {id,isActive:published,activeIds};
    } catch(error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  },
  async setPublication(id,isActive){const client=await pool.connect();try{await client.query('BEGIN');const {rows}=await client.query('SELECT id FROM products WHERE id=$1 FOR UPDATE',[id]);if(!rows.length)throw notFound();await client.query('UPDATE products SET is_active=$2 WHERE id=$1',[id,isActive]);if(isActive) await client.query('UPDATE product_variants SET is_active=true,updated_at=now() WHERE product_id=$1 AND (volume_value IS NOT NULL OR NOT EXISTS (SELECT 1 FROM product_variants sized WHERE sized.product_id=$1 AND sized.volume_value IS NOT NULL)) AND NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id=$1 AND v.is_active)',[id]);await client.query('COMMIT');return {id,isActive};}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}},
  async deleteProduct(id){const client=await pool.connect();try{await client.query('BEGIN');const {rows}=await client.query('SELECT id FROM products WHERE id=$1 FOR UPDATE',[id]);if(!rows.length)throw notFound();const linked=await client.query('SELECT 1 FROM product_variants WHERE product_id=$1 AND source_product_id<>$1 LIMIT 1',[id]);if(linked.rowCount)throw Object.assign(new Error('Це основний товар із варіантами об’єму. Спочатку потрібно окремо опрацювати варіанти.'),{status:409});const audit=await client.query('SELECT 1 FROM product_merge_audit WHERE source_product_id=$1 OR canonical_product_id=$1 LIMIT 1',[id]);if(audit.rowCount)throw Object.assign(new Error('Товар пов’язаний з об’єднанням об’ємів. Видалення заблоковано, щоб не пошкодити каталог.'),{status:409});await client.query('DELETE FROM product_variants WHERE source_product_id=$1 AND product_id=$1',[id]);await client.query('DELETE FROM products WHERE id=$1',[id]);await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');if(error.code==='23503')throw Object.assign(new Error('Товар має пов’язані записи. Приховайте його замість видалення.'),{status:409});throw error;}finally{client.release();}},
  async archiveProduct(id){return this.setPublication(id,false);}
 };
}
