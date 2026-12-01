CREATE TABLE IF NOT EXISTS delivery_orders (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(32) UNIQUE NOT NULL,
  restaurant_name VARCHAR(120) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  courier_name VARCHAR(120) NOT NULL DEFAULT 'Unassigned',
  status VARCHAR(32) NOT NULL DEFAULT 'PLACED',
  eta_minutes INTEGER NOT NULL CHECK (eta_minutes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_delivery_orders_status
  ON delivery_orders (status);

INSERT INTO delivery_orders (order_code, restaurant_name, customer_name, courier_name, status, eta_minutes)
VALUES
  ('ORD-7001', 'Spice Route Kitchen', 'Aarav M.', 'Vikram R.', 'OUT_FOR_DELIVERY', 12),
  ('ORD-7002', 'Bistro Verde', 'Sneha K.', 'Priya S.', 'PREPARING', 24),
  ('ORD-7003', 'Noodle House', 'Rohan D.', 'Unassigned', 'PLACED', 32)
ON CONFLICT (order_code) DO NOTHING;
