-- Additive mobile-only recovery metadata; no changes to existing authorizations.
CREATE TABLE IF NOT EXISTS pro_recovery_state (
 account_id TEXT PRIMARY KEY,
 revision INTEGER NOT NULL CHECK(revision>0)
);
CREATE TABLE IF NOT EXISTS pro_recovery_operations (
 operation_id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL,
 device_id TEXT NOT NULL,
 revision INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pro_recovery_operation_expiry ON pro_recovery_operations(expires_at);
CREATE TABLE IF NOT EXISTS pro_recovery_audit (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('recover','unbind','reset')),
 result TEXT NOT NULL CHECK(result IN ('success','denied','failed')),
 reason TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pro_recovery_audit_account ON pro_recovery_audit(account_id,action,created_at DESC,id DESC);
