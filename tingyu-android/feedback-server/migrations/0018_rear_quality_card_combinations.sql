ALTER TABLE pro_cards ADD COLUMN rear_quality_included INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_card_batches ADD COLUMN rear_quality_included INTEGER NOT NULL DEFAULT 0;

UPDATE pro_cards SET rear_quality_included=1
WHERE card_type='rear_quality_lifetime' OR product_id IN ('full-year','full-life');
UPDATE pro_card_batches SET rear_quality_included=1
WHERE card_type='rear_quality_lifetime' OR product_id IN ('full-year','full-life');
