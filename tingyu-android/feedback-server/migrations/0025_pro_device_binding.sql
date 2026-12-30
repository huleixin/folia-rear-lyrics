-- Optional same-device convenience restoration. No raw Android identifier is stored.
CREATE TABLE IF NOT EXISTS pro_device_bindings (
 device_id TEXT PRIMARY KEY, account_id TEXT NOT NULL, scope_hash TEXT NOT NULL UNIQUE,
 recovery_revision INTEGER NOT NULL, token_hash TEXT NOT NULL, last_restore_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS pro_device_auto_restored (
 device_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL
);
-- A normal unbind, revocation, or account replacement cannot leave a usable old enrollment.
CREATE TRIGGER IF NOT EXISTS pro_device_binding_invalidate
AFTER UPDATE OF status,account_id ON pro_devices
WHEN NEW.status <> 'active' OR NEW.account_id <> OLD.account_id
BEGIN DELETE FROM pro_device_bindings WHERE device_id=OLD.id; END;
CREATE TRIGGER IF NOT EXISTS pro_device_binding_remove
AFTER DELETE ON pro_devices
BEGIN DELETE FROM pro_device_bindings WHERE device_id=OLD.id; DELETE FROM pro_device_auto_restored WHERE device_id=OLD.id; END;
CREATE TRIGGER IF NOT EXISTS pro_account_binding_invalidate
AFTER UPDATE OF status ON pro_accounts WHEN NEW.status <> 'active'
BEGIN DELETE FROM pro_device_bindings WHERE account_id=OLD.id; END;
CREATE TRIGGER IF NOT EXISTS pro_account_binding_remove
AFTER DELETE ON pro_accounts
BEGIN DELETE FROM pro_device_bindings WHERE account_id=OLD.id; END;
CREATE TRIGGER IF NOT EXISTS pro_recovery_binding_invalidate
AFTER UPDATE OF revision ON pro_recovery_state WHEN NEW.revision <> OLD.revision
BEGIN DELETE FROM pro_device_bindings WHERE account_id=OLD.account_id; END;
