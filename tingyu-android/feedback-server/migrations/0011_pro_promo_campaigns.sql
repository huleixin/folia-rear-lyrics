-- 0011_pro_promo_campaigns.sql
-- 听屿音效 Pro · 限量免费体验活动系统：
-- 1. 活动配置与实时计数、Token 硬预算控制表 pro_promo_campaigns（默认 draft 关闭，由管理员手动发布）。
-- 2. 活动领取记录与并发防重领表 pro_promo_claims（支持脱敏查询、额度消耗追踪与撤销）。
-- 3. pro_accounts 增加独立活动体验权益字段，绝不覆盖或降级现有付费 Pro / 内部测试权益。
-- 4. 日预算表区分 promo_requests / promo_tokens，并增加独立活动 AI 门控 promo_ai_enabled（默认 false）。

CREATE TABLE IF NOT EXISTS pro_promo_campaigns (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft', -- 'draft' | 'active' | 'paused' | 'ended'
    ai_enabled INTEGER NOT NULL DEFAULT 1, -- 1 开启活动 AI，0 一键停止活动 AI 调用
    claim_paused INTEGER NOT NULL DEFAULT 0, -- 1 一键停止领取
    max_claims INTEGER NOT NULL DEFAULT 100,
    claimed_count INTEGER NOT NULL DEFAULT 0,
    trial_days INTEGER NOT NULL DEFAULT 7,
    ai_calls_per_claim INTEGER NOT NULL DEFAULT 2,
    token_budget INTEGER NOT NULL DEFAULT 100000,
    tokens_used INTEGER NOT NULL DEFAULT 0,
    requests_count INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd REAL NOT NULL DEFAULT 0,
    blocked_claim_attempts INTEGER NOT NULL DEFAULT 0,
    starts_at INTEGER NOT NULL DEFAULT 0,
    ends_at INTEGER NOT NULL DEFAULT 0,
    announcement_id TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pro_promo_campaigns_status ON pro_promo_campaigns(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS pro_promo_claims (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    install_id_hash TEXT NOT NULL,
    device_fingerprint_hash TEXT NOT NULL DEFAULT '',
    ip_key TEXT NOT NULL DEFAULT '',
    device_label TEXT NOT NULL DEFAULT '',
    app_version_name TEXT NOT NULL DEFAULT '',
    app_version_code INTEGER NOT NULL DEFAULT 0,
    pro_expires_at INTEGER NOT NULL DEFAULT 0,
    ai_calls_granted INTEGER NOT NULL DEFAULT 0,
    ai_calls_used INTEGER NOT NULL DEFAULT 0,
    ai_tokens_used INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'revoked'
    preserved_existing_pro INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(campaign_id, account_id),
    UNIQUE(campaign_id, install_id_hash)
);
CREATE INDEX IF NOT EXISTS idx_pro_promo_claims_campaign ON pro_promo_claims(campaign_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pro_promo_claims_account ON pro_promo_claims(account_id, status);

ALTER TABLE pro_accounts ADD COLUMN promo_campaign_id TEXT NOT NULL DEFAULT '';
ALTER TABLE pro_accounts ADD COLUMN promo_expires_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN promo_ai_calls_remaining INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN promo_ai_calls_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN promo_ai_tokens_used INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ai_tuner_daily_budget ADD COLUMN promo_requests INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN promo_tokens INTEGER NOT NULL DEFAULT 0;

INSERT OR IGNORE INTO ai_tuner_config(key, value, updated_at) VALUES
    ('promo_ai_enabled', 'false', 0);

INSERT OR IGNORE INTO pro_promo_campaigns(
    id, name, subtitle, description, status, ai_enabled, claim_paused,
    max_claims, claimed_count, trial_days, ai_calls_per_claim,
    token_budget, tokens_used, requests_count, estimated_cost_usd,
    blocked_claim_attempts, starts_at, ends_at, announcement_id, created_at, updated_at
) VALUES (
    'promo_initial_7d',
    '听屿音效 Pro · 首批 7 天限免体验',
    '限时免费体验 7 天高级声境（含鲜明模式）与 2 次真实 AI 调音',
    '限量 100 名用户领取：立即体验 7 天官方鲜明声境，并赠送 2 次真实 AI 调音（不每日刷新）。体验期满或活动结束后，已保存配方仍可在本地永久免费使用。',
    'draft', 1, 0,
    100, 0, 7, 2,
    100000, 0, 0, 0,
    0, 0, 0, '', 0, 0
);
