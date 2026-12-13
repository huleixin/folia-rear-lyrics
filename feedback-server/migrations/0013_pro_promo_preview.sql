-- 0013_pro_promo_preview.sql
-- 为限免体验活动增加后台与指定内测设备预览配置（仅授权开发者/指定内测设备可见，不开放给普通用户、不占名额）。

ALTER TABLE pro_promo_campaigns ADD COLUMN preview_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_promo_campaigns ADD COLUMN preview_internal_testers INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pro_promo_campaigns ADD COLUMN preview_beta_device_ids_json TEXT NOT NULL DEFAULT '[]';
