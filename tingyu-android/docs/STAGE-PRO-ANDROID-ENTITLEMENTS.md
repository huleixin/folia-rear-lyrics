# Mobile Stage Pro entitlement handoff

Only the mobile product is in scope. The source changes have no deployment side effect.

## Behavior
- Stage access is account-bound through the existing device-auth/activation/recovery protocol and independent of local resource state. Expiry encoding: 0 absent; -1 permanent; positive Unix milliseconds. Removing the pack only disables Smart Stage.
- On the older Worker, opening Stage Pro explicitly checks the current authenticated device, then reads its existing authenticated receipt history if the new field is absent. Only exact full-combo card types with exact full_pro scope count, never the calculated aggregate of separate Sound + Hi-Fi cards. At most 20 receipt pages. Chronological renewal extends the original window. No extra polling on playback.
- Matching Worker applies an additive D1 migration, fills historical real combo expiry, and supports new stage_trial and stage_lifetime inside the existing atomic redemption and recovery flow. It rejects only Stage-only cards on builds below 569 without consuming them. The version is a compatibility check, not an authentication factor.
- Admin Stage test card issuance is disabled by default unless STAGE_PRO_TEST_CARDS_ENABLED=true. Future sales require an independent STAGE_PRO_SALES_ENABLED=true flag plus the existing catalog group switch, a positive verified price and an official item URL. Leave both flags off by default.
- The one Compose manager can be reached from the existing Entitlements page and Smart Stage mode row. Recognition, manifest check and download are separate; the signed descriptor's actual byte size is shown before the user's explicit confirmation.

## Deploy/revert order
After approval: verify D1 backup and current Worker deployment ID, apply additive 0020 migration before deploying the Worker, verify existing product routes, and check signed data-only pack access through the scoped beta distribution before uploading the APK. If reverting, restore the previous Worker and release policy; leave the additive column intact and do not erase grants/receipts. Don't enable commerce or issue real production cards during beta.

## Touched
ProAuthManager / ProAuthStore / StageComboReceipt / Pro entitlement bridge data; EntitlementsSettingsPage / EntitlementProductCatalog / TingyuChromePlugin / nativeChrome / LyricsStageSettingsPage; bundled pro-products catalog (Stage default unset/off); Worker proCards / proAdmin / proProducts / unified admin UI / additive migration and fixture tests. No changes to Drive, Media3, Pixi visual behavior, or the existing soundtrack, Hi-Fi, rear quality, and AI perks.

## Tests
SQLite Worker tests exercise test issuance gate, old build refusal, independent grants, true combo concept vs unrelated privileges, default-off storefront, and exact historical date backfill. Kotlin model tests exercise the older-Worker exact receipt proof, dated renewals, expiration and separate account binding.

## 2026-12-20：独立舞台 Pro 测试授权上线
已获授权，仅开启 Android 测试卡发放。生产 Worker 从线上版本的 source map 重建，43 个模块中 38 个与原线上等价，5 个改动限舞台授权/管理。D1 只应用 0020_stage_pro.sql，保留回滚版本与数据库恢复点，不触碰未登记的 0019。测试卡固定单设备、兑换后 7 天，最多 10 张/批，不附赠 AI 或其他权益；永久发卡和公开销售关闭。13 项 Worker 定向回归通过，线上管理页包含测试卡按钮、公开商品配置与旧版完全一致；private_beta 569/rev245、stable 567/rev33、testing 300/rev10 未变。线上自动化发卡写入请求被边缘访问规则拦截，没有创建测试卡；实际后台操作待账号验证。无需重新打包。
