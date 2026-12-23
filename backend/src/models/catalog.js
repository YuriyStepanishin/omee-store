import {createHash} from 'node:crypto';
import {canonicalProduct, variantJson} from './productVariants.js';
import {catalogDetails} from './catalogDetails.js';
import {productReviewSummary} from './reviews.js';

const catalogProductLine = `CASE
 WHEN to_jsonb(c)->>'section' IN ('hair','body','accessories') THEN to_jsonb(c)->>'section'
 WHEN lower(coalesce(p.characteristics->>'Лінійка',p.characteristics->>'audience','')) IN ('hair','догляд за волоссям') THEN 'hair'
 WHEN lower(coalesce(p.characteristics->>'Лінійка',p.characteristics->>'audience','')) IN ('body','догляд за тілом') THEN 'body'
 WHEN lower(coalesce(p.characteristics->>'Лінійка',p.characteristics->>'audience','')) IN ('other','інше') THEN 'other'
 WHEN concat_ws(' ',c.name,p.characteristics->>'group',p.characteristics->>'Група',p.characteristics->>'Категорія',p.characteristics->'sourceData'->>'category',p.characteristics->'sourceData'->>'group') ~* 'волосс|шампун|кондиціонер|маск.*волос|стайлінг|фарб.*волос|hair|scalp' THEN 'hair'
 WHEN concat_ws(' ',c.name,p.characteristics->>'group',p.characteristics->>'Група',p.characteristics->>'Категорія',p.characteristics->'sourceData'->>'category',p.characteristics->'sourceData'->>'group') ~* 'тіл|шкір|облич|рук|ніг|душ|body|skin|face|крем|лосьйон|скраб' THEN 'body'
 ELSE 'other' END`;

export async function loadCatalog(pool,{includeDrafts=false,productId=null,productIds=null}={}) {
 const result=await pool.query(
  `SELECT p.id,p.name AS title,p.sku,c.name AS category,p.price,p.old_price AS "oldPrice",p.stock,p.description,p.badges,b.name AS "brandName",
  p.characteristics->>'sourceCoverImage' AS "coverImage",p.characteristics->'sourceSharedImages' AS "sharedImages",${variantJson()} AS variants,${productReviewSummary},
  (COALESCE(p.characteristics,'{}'::jsonb)-'sourceData') || jsonb_build_object('sourceData',
    (SELECT COALESCE(jsonb_object_agg(key,value),'{}'::jsonb)
     FROM jsonb_each(CASE WHEN jsonb_typeof(p.characteristics->'sourceData')='object' THEN p.characteristics->'sourceData' ELSE '{}'::jsonb END)
     WHERE key IN ('brand','category','group','subcategory','characteristics','productDescription','description','formulaFeatures','usage','recommendation','activeIngredients','inciIngredients'))
  ) AS characteristics,
  (p.is_active AND c.is_active) AS "isPublished",
  COALESCE((SELECT json_agg(image_url ORDER BY (image_url LIKE 'https://res.cloudinary.com/%') DESC,sort_order,id)
   FROM product_images WHERE product_id=p.id),'[]'::json) AS images
  FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE ${includeDrafts?'TRUE':'p.is_active AND c.is_active'} AND ${canonicalProduct} AND ($1::uuid IS NULL OR p.id=$1::uuid) AND ($2::uuid[] IS NULL OR p.id=ANY($2::uuid[])) ORDER BY p.created_at DESC,p.id`,[productId,productIds]);
 return result.rows.map(row=>({...row,...catalogDetails(row),image:row.coverImage||row.images[0]||row.sharedImages?.[0]||'',price:Number(row.price),oldPrice:row.oldPrice===null?null:Number(row.oldPrice)}));
}

export async function loadCartProducts(pool, ids) {
 const sourceIds = [...new Set(ids)];
 if (sourceIds.length === 0) return [];
 const {rows} = await pool.query(
  'SELECT DISTINCT product_id FROM product_variants WHERE source_product_id=ANY($1::uuid[])',
  [sourceIds]
 );
 const productIds = [...new Set([...sourceIds, ...rows.map(row => row.product_id)])];
 return loadCatalog(pool, {productIds});
}

export async function loadCatalogCategories(pool,{includeInactive=false}={}){return (await pool.query("SELECT id,name,slug FROM categories WHERE slug NOT LIKE 'import-%' AND slug NOT LIKE 'brand-%' AND ($1::boolean OR is_active) ORDER BY name",[includeInactive])).rows;}

const publicCatalogOrders = Object.freeze({
 random:`(EXISTS (SELECT 1 FROM product_variants stock_variant
   WHERE stock_variant.product_id=p.id AND stock_variant.is_active
     AND stock_variant.stock > 0 AND stock_variant.price > 0)) DESC,md5(p.id::text || $7::text),p.id`,
 newest:'p.created_at DESC,p.id',
 price_asc:'p.price ASC,p.id',
 price_desc:'p.price DESC,p.id',
 name:'p.name ASC,p.id'
});
const sortMode = sort => typeof sort === 'string' && Object.hasOwn(publicCatalogOrders,sort) ? sort : 'random';
const shuffleKey = seed => typeof seed === 'string' && /^[a-f0-9]{16}$/.test(seed) ? seed : '0000000000000000';

export function orderDemoCatalog(products, sort, seed) {
 const mode=sortMode(sort);
 if(mode==='newest')return products;
 if(mode==='name')return [...products].sort((a,b)=>a.title.localeCompare(b.title,'uk'));
 if(mode==='price_asc'||mode==='price_desc')return [...products].sort((a,b)=>(a.price-b.price)*(mode==='price_asc'?1:-1));
 const key=shuffleKey(seed);
 const purchasable = product => Number(product.price) > 0 && (product.stock === undefined || Number(product.stock) > 0);
 return products.map(product=>({product,available:product.variants?.length
  ? product.variants.some(v=>v.isActive && Number(v.stock)>0 && Number(v.price)>0) : purchasable(product),
  rank:createHash('md5').update(String(product.id)+key).digest('hex')}))
  .sort((a,b)=>Number(b.available)-Number(a.available)||a.rank.localeCompare(b.rank)||String(a.product.id).localeCompare(String(b.product.id)))
  .map(item=>item.product);
}

// A deterministic rank for each page visit keeps LIMIT/OFFSET consistent.
// Paginated public listing. All filters apply in SQL before LIMIT/OFFSET.
export async function loadCatalogPage(pool,{page=1,limit=24,search='',brand='',category='',line='',sort='random',seed,care}={}) {
 const safePage=Math.max(1,Math.min(100000,Math.floor(Number(page)||1)));
 const safeLimit=Math.max(1,Math.min(48,Math.floor(Number(limit)||24)));
 const q=String(search).trim().slice(0,120);
 const selectedBrand=String(brand).trim().slice(0,120);
 const selectedCategory=String(category).trim().slice(0,120);
 const selectedLine=['hair','body','other'].includes(line)?line:'';
 const mode=sortMode(sort);
 const order=publicCatalogOrders[mode];
 const pageValues=[q,selectedBrand,selectedCategory,selectedLine,safeLimit,(safePage-1)*safeLimit];
 if(mode==='random')pageValues.push(shuffleKey(seed));
 const section = line === 'sale'
   ? `AND (p.old_price > p.price OR EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(p.badges,'[]'::jsonb)) AS badge WHERE lower(btrim(badge->>'label'))='акція')
     OR EXISTS (SELECT 1 FROM product_variants v JOIN products src ON src.id=v.source_product_id
       WHERE v.product_id=p.id AND v.is_active AND src.old_price>v.price))`
   : line === 'accessories'
     ? `AND (CASE WHEN to_jsonb(c)->>'section' IN ('hair','body','accessories') THEN to_jsonb(c)->>'section'='accessories' ELSE concat_ws(' ',c.name,p.name,p.characteristics->>'group',p.characteristics->>'Категорія',p.characteristics->'sourceData'->>'category')
       ~* '(аксесуар|гребін|щітк|брашинг|резинк|гумк[аи] для волос|заколк|шпильк|крабик|косметичк|обруч для волос|hairbrush|hair brush|scrunchie|accessories)' END)`
     : '';
 const countValues=[q,selectedBrand,selectedCategory,selectedLine];
 let careGroups=[];
 if(typeof care==='string' && care.length<=3000){
   try {
     const parsed=JSON.parse(care);
     if(Array.isArray(parsed) && parsed.length<=6 && parsed.every(group=>
       Array.isArray(group) && group.length && group.length<=8 &&
       group.every(item=>typeof item==='string' && item.length<=60))) careGroups=parsed;
   } catch { /* Ignore malformed optional filters. */ }
 }
 const careClause=values=>careGroups.map(group=>
   ` AND string_to_array(coalesce(p.characteristics->>'Фільтри догляду',''),'|') && $${values.push(group)}::text[]`
 ).join('');
 const where=`p.is_active AND c.is_active AND ${canonicalProduct} ${section}
 AND ($1::text='' OR p.name ILIKE '%'||$1||'%' OR p.sku ILIKE '%'||$1||'%' OR b.name ILIKE '%'||$1||'%'
  OR EXISTS (
   SELECT 1 FROM product_variants v
   WHERE v.product_id=p.id AND v.is_active AND v.sku ILIKE '%'||$1||'%'
  ))
 AND ($2::text='' OR b.name=$2)
 AND ($3::text='' OR c.name=$3 OR p.characteristics->>'group'=$3 OR p.characteristics->'sourceData'->>'category'=$3)
 AND ($4::text='' OR ${catalogProductLine}=$4)`;
 const count=await pool.query(`SELECT count(*)::integer AS total FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id WHERE ${where}${careClause(countValues)}`,countValues);
 const total=count.rows[0].total;
 const result=await pool.query(`SELECT p.id,p.name AS title,p.sku,c.name AS category,p.price,p.old_price AS "oldPrice",p.stock,p.description,p.badges,b.name AS "brandName",
 ${variantJson()} AS variants,${productReviewSummary},
 (COALESCE(p.characteristics,'{}'::jsonb)-'sourceData') || jsonb_build_object('sourceData',
 (SELECT COALESCE(jsonb_object_agg(key,value),'{}'::jsonb) FROM jsonb_each(CASE WHEN jsonb_typeof(p.characteristics->'sourceData')='object' THEN p.characteristics->'sourceData' ELSE '{}'::jsonb END)
 WHERE key IN ('brand','category','group','subcategory','characteristics','productDescription','description','formulaFeatures','usage','recommendation','activeIngredients','inciIngredients'))) AS characteristics,
 p.characteristics->>'sourceCoverImage' AS "coverImage",p.characteristics->'sourceSharedImages' AS "sharedImages",true AS "isPublished",
 COALESCE((SELECT json_agg(image_url ORDER BY (image_url LIKE 'https://res.cloudinary.com/%') DESC,sort_order,id) FROM (SELECT image_url,sort_order,id FROM product_images WHERE product_id=p.id ORDER BY (image_url LIKE 'https://res.cloudinary.com/%') DESC,sort_order,id LIMIT 1) cover),'[]'::json) AS images
 FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id
 WHERE ${where}${careClause(pageValues)} ORDER BY ${order} LIMIT $5 OFFSET $6`,pageValues);
 return {products:result.rows.map(row=>{const product={...row,...catalogDetails(row),image:row.coverImage||row.images[0]||row.sharedImages?.[0]||'',price:Number(row.price),oldPrice:row.oldPrice===null?null:Number(row.oldPrice)};return {...product,images:[product.image],characteristics:{},details:[]};}),page:safePage,limit:safeLimit,total,pages:Math.ceil(total/safeLimit)};
}

// Filter options are computed across all published canonical products, not the current page.
export function catalogFacetsFromRows(rows) {
 const sorted = values => [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,'uk'));
 const categoriesByLine = Object.fromEntries(['hair','body','other'].map(line =>
   [line, sorted(rows.filter(row => row.line === line).map(row => row.category))]
 ));
 return {categories:sorted(rows.map(row => row.category)),brands:sorted(rows.map(row => row.brand)),categoriesByLine};
}
export async function loadCatalogFacets(pool) {
 const {rows}=await pool.query(`SELECT DISTINCT c.name AS category,b.name AS brand,${catalogProductLine} AS line
  FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id
  WHERE p.is_active AND c.is_active AND ${canonicalProduct}`);
 return catalogFacetsFromRows(rows);
}
