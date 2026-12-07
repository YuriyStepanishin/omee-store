ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS altegio_product_id bigint UNIQUE CHECK (altegio_product_id > 0);
