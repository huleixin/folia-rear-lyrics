-- Grant genuine historical combo redeemers without inheriting unrelated separately bought perks.
-- 0 = no grant, -1 = permanent, positive = paid expiry in Unix milliseconds.
ALTER TABLE pro_accounts ADD COLUMN stage_pro_expires_at INTEGER NOT NULL DEFAULT 0;
WITH RECURSIVE
combo AS (
    SELECT redeemed_account_id AS account_id, redeemed_at, duration_days,
        card_type, ROW_NUMBER() OVER(PARTITION BY redeemed_account_id ORDER BY redeemed_at, id) AS n
    FROM pro_cards
    WHERE status = 'redeemed' AND redeemed_at > 0 AND redeemed_account_id <> ''
      AND entitlement_scope = 'full_pro'
      AND card_type IN ('full_trial','full_monthly','full_yearly','full_lifetime')
),
grants(account_id, n, expiry) AS (
    SELECT account_id, 0, 0 FROM combo WHERE n = 1
    UNION ALL
    SELECT c.account_id, c.n, CASE
        WHEN g.expiry = -1 OR c.card_type = 'full_lifetime' OR c.duration_days = 0 THEN -1
        ELSE MAX(g.expiry,c.redeemed_at) + c.duration_days * 86400000 END
    FROM grants g JOIN combo c ON c.account_id = g.account_id AND c.n = g.n + 1
)
UPDATE pro_accounts SET stage_pro_expires_at = (
    SELECT expiry FROM grants WHERE account_id = pro_accounts.id ORDER BY n DESC LIMIT 1
) WHERE id IN (SELECT account_id FROM combo);
