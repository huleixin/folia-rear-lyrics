-- feedback-server/migrations/0014_hifi_pro_entitlements.sql
-- 听屿 Hi-Fi Pro 独立卡密与权益扩展（复用现有 pro_accounts / pro_cards / pro_devices 体系，完全兼容已有音效 Pro 与 AI 额度）

ALTER TABLE pro_card_batches ADD COLUMN entitlement_scope TEXT NOT NULL DEFAULT 'sound_pro';
ALTER TABLE pro_cards ADD COLUMN entitlement_scope TEXT NOT NULL DEFAULT 'sound_pro';

ALTER TABLE pro_accounts ADD COLUMN hifi_pro_active INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN hifi_expires_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN hifi_source TEXT NOT NULL DEFAULT 'free';

ALTER TABLE pro_promo_campaigns ADD COLUMN campaign_scope TEXT NOT NULL DEFAULT 'sound_pro';

CREATE INDEX IF NOT EXISTS idx_pro_cards_scope_status ON pro_cards(entitlement_scope, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pro_accounts_hifi ON pro_accounts(hifi_pro_active, hifi_expires_at, status);

INSERT OR IGNORE INTO ai_tuner_config (key, value, updated_at) VALUES
  ('hifi_pro_enabled', 'true', 0),
  ('usb_exclusive_default_enabled', 'false', 0);
