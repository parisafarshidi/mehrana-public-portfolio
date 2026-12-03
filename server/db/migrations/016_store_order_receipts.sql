ALTER TABLE store_orders ADD COLUMN receipt_path TEXT NOT NULL DEFAULT '';
ALTER TABLE store_orders ADD COLUMN receipt_mime_type TEXT NOT NULL DEFAULT '';
ALTER TABLE store_orders ADD COLUMN receipt_uploaded_at TEXT NOT NULL DEFAULT '';
