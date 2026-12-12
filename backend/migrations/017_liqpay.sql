CREATE TABLE liqpay_settings (
  id uuid PRIMARY KEY,
  public_key text NOT NULL,
  secret text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  current_config boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX liqpay_single_current ON liqpay_settings(current_config) WHERE current_config;
CREATE TABLE liqpay_transactions (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  config_id uuid NOT NULL REFERENCES liqpay_settings(id),
  payment_id text UNIQUE,
  state text NOT NULL DEFAULT 'pending',
  updated_at timestamptz NOT NULL DEFAULT now()
);
