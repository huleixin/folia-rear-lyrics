ALTER TABLE pro_accounts ADD COLUMN rear_quality_expires_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN purchased_ai_access INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_cards ADD COLUMN product_id TEXT NOT NULL DEFAULT '';
ALTER TABLE pro_card_batches ADD COLUMN product_id TEXT NOT NULL DEFAULT '';
