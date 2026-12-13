-- 0008_pro_admin_enhancements.sql
-- 听屿音效 Pro 第四阶段管理后台增强：
-- 1. 补充账户级已用 AI 次数与已用 Token 累计字段
-- 2. 补充 AI 请求明细的请求者类型、错误码、错误原因、延迟与模型字段（严禁写入密钥、卡密或恢复码）

ALTER TABLE pro_accounts ADD COLUMN ai_calls_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_accounts ADD COLUMN ai_tokens_used INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ai_tuner_requests ADD COLUMN actor_type TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_tuner_requests ADD COLUMN error_code TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_tuner_requests ADD COLUMN error_message TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_tuner_requests ADD COLUMN model TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_ai_tuner_requests_created ON ai_tuner_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pro_accounts_updated ON pro_accounts(updated_at DESC);
