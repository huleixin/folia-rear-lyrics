-- Run against the official DB only when the official storefront is enabled.
-- The cutoff is inserted once. Retrying preserves both the cutoff and permanent entitlements.
INSERT OR IGNORE INTO ai_tuner_config(key,value,updated_at)
VALUES('rear_quality_launched_at', CAST(unixepoch('subsec') * 1000 AS INTEGER),
       CAST(unixepoch('subsec') * 1000 AS INTEGER));

WITH cutoff AS (
    SELECT CAST(value AS INTEGER) AS launch_ms FROM ai_tuner_config WHERE key='rear_quality_launched_at'
), matching_receipts AS (
    SELECT id, redeemed_account_id,
        ROW_NUMBER() OVER(PARTITION BY redeemed_account_id ORDER BY redeemed_at,id) AS first_receipt
    FROM pro_cards CROSS JOIN cutoff
    WHERE status='redeemed' AND redeemed_at>0 AND redeemed_at<launch_ms
        AND card_type IN ('monthly','yearly','lifetime','full_monthly','full_yearly','full_lifetime')
        AND entitlement_scope IN ('sound_pro','full_pro')
)
UPDATE pro_accounts AS accounts
SET rear_quality_source='legacy_sound_pro',
    rear_quality_granted_at=cutoff.launch_ms,
    rear_quality_evidence_id=matching_receipts.id,
    rear_quality_expires_at=0
FROM matching_receipts CROSS JOIN cutoff
WHERE accounts.id=matching_receipts.redeemed_account_id
    AND matching_receipts.first_receipt=1 AND accounts.status='active'
    AND (accounts.rear_quality_source='' OR accounts.rear_quality_expires_at>0);
