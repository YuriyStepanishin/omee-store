CREATE TABLE altegio_sales_queue (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','sending','done','review','skipped')),
  document_id bigint UNIQUE,
  reason text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'done') = (document_id IS NOT NULL))
);
