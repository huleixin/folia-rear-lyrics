-- Keep legacy public assets addressable while isolating newly uploaded private assets.
ALTER TABLE announcement_images ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'
  CHECK (visibility IN ('public', 'private_beta'));
ALTER TABLE announcement_images ADD COLUMN encryption_key TEXT NOT NULL DEFAULT '';
ALTER TABLE announcement_images ADD COLUMN encryption_iv TEXT NOT NULL DEFAULT '';
ALTER TABLE announcement_images ADD COLUMN cipher_sha256 TEXT NOT NULL DEFAULT '';
