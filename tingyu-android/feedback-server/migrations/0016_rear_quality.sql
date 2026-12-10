ALTER TABLE pro_accounts ADD COLUMN rear_quality_source TEXT NOT NULL DEFAULT '';
ALTER TABLE pro_accounts ADD COLUMN rear_quality_granted_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN rear_quality_evidence_id TEXT NOT NULL DEFAULT '';
CREATE INDEX idx_pro_cards_rear_history ON pro_cards(redeemed_account_id, redeemed_at, id);
INSERT OR IGNORE INTO ai_tuner_config(key,value,updated_at) VALUES('rear_quality_price_cents','390',0);
