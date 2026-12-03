ALTER TABLE store_orders ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_store_orders_user_created ON store_orders(user_id, created_at DESC);
