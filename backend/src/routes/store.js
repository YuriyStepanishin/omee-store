import {Router} from 'express';
import {requireRole} from '../middleware/auth.js';
import {storeController} from '../controllers/store.js';
export function storeRoutes(config,dataDir,directory) {
 const router=Router();
 const controller=storeController(config,dataDir,directory);
 
 router.use(['/store-info','/store-banners','/store-journal','/catalog','/catalog-page','/catalog-facets','/cart-products'],(req,res,next)=>{
   res.set('Cache-Control','no-store');
   next();
 });

 router.get('/store-info',controller.info);
 router.get('/store-banners',controller.banners);
 router.get('/store-journal',controller.journal);
 router.get('/catalog',controller.catalog);
 router.get('/catalog-page',controller.catalogPage);
 router.post('/cart-products',controller.cartProducts);
 router.get('/catalog-facets',controller.catalogFacets);
 router.get('/catalog/:id',controller.product);
 router.get('/admin/catalog',requireRole(config,'ADMIN'),controller.adminCatalog);
 router.post('/orders',controller.order);
 return router;
}
