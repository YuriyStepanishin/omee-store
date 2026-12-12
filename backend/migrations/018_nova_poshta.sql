ALTER TABLE orders
  ADD COLUMN np_state text CHECK (np_state IN ('pending','issued')),
  ADD COLUMN np_document_ref uuid,
  ADD COLUMN np_cost numeric(12,2);
CREATE UNIQUE INDEX orders_np_document_ref ON orders(np_document_ref) WHERE np_document_ref IS NOT NULL;
