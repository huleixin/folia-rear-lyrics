import { uploadReleaseDelta, reviewReleaseDelta, downloadPrivateDelta, downloadStableDelta } from './release-deltas.mjs';
import { readClientProProducts, readProProducts, updateProProducts } from './proProducts.mjs';
import { hasDriveAccess, forwardDrive } from './console-products.mjs';
import { getUnifiedReleases } from './unified-releases.mjs';
import {getUnifiedReleaseOps} from './unified-release-ops.mjs';
import { getUnifiedReadModel } from './unified-read-models.mjs';
import { drivePage, driveScript } from './unified-drive.mjs';
import { json, identity, limitedJson, equal, signed, ipKey, rate, challenge, globalAdmission, random, hash } from './security.mjs';
import { submit, status, cleanup } from './feedback.mjs';
import { list, issues, stats, detail } from './admin.mjs';
import {
  publicUpdatePolicy,
  publicReleaseHistory,
  getConsoleOverview,
  listReleases,
  upsertCandidateRelease,
  updateReleaseReview,
  probeReleaseNodes,
  probeAllActiveNodes,
  publishApprovedRelease,
  withdrawPublishedRelease,
  mutateChannelPolicy,
  recordExternalNodeSync,
  listAuditLogs,
  updateFeedbackReleaseLink,
  updateIssueReleaseNote,
} from './releases.mjs';
import {
  submitTelemetryHeartbeat,
  submitTelemetryUpdateEvent,
  submitTelemetryListening,
  syncOfficialDownloadCounts,
  rollupAndPruneTelemetry,
  getAdminTelemetrySummary,
  getAdminTelemetryListening,
  updateAdminTelemetryConfig,
  clearEnvTelemetryCaches,
  isD1QuotaError,
} from './telemetry.mjs';
import {
  redeemBetaInvite,
  verifyBetaDevice,
  leaveBetaProgram,
  getPrivateBetaPolicy,
  getPrivateBetaHistory,
  getPrivateBetaAnnouncements,
  getBetaVaultSource,
  downloadPrivateBetaApk,
  getAdminBetaOverview,
  createAdminBetaInvite,
  cancelAdminBetaInvite,
  updateAdminBetaDevice,
  revokeAdminBetaDevice,
  revokeAllTesters,
  uploadPrivateBetaApk,
} from './beta.mjs';
import {
  getPromoteCandidates,
  listPromoteJobs,
  getPromoteJobDetail,
  startBetaPromoteJob,
  retryPromoteStaticSync,
  runnerClaimPromoteJob,
  runnerDownloadPromoteApk,
  runnerUpdatePromoteProgress,
  runnerFinalizePromote,
  runnerReportSyncResult,
  runnerFailPromoteJob,
} from './promote.mjs';
import {
  getAiTunerStatus,
  handleAiTunerRequest,
} from './aiTuner.mjs';
import {
  redeemProCard, listProRedemptions,
  recoverProAccount,
  getProStatus,
  unbindProDevice,
  resetProRecoveryCode,
} from './proCards.mjs';
import {
  getPublicCurrentPromo,
  getPromoStatusForDevice,
  claimPromoCampaign,
  listAdminPromoCampaigns,
  saveAdminPromoCampaign,
  mutateAdminPromoCampaign,
  listAdminPromoClaims,
  revokeAdminPromoClaim,
  createPromoAnnouncementDraft,
} from './proPromo.mjs';
import {
  getAdminProOverview,
  updateAdminProAiConfig,
  createAdminProCardsBatch,
  listAdminProCards,
  mutateAdminProCardStatus,
  batchMutateAdminProCards,
  listAdminProAccounts,
  setAdminProInternalTester,
  adjustAdminProAccount,
  setAdminProAccountStatus,
  adminResetProRecoveryCode,
  adminUnbindProDevice,
  listAdminProRequests,
  adminTestProConnectivity,
} from './proAdmin.mjs';
import { announcementRunner, dispatchAnnouncementSync } from './announcement-sync.mjs';
import {
  publicAnnouncementsFeed,
  publicAnnouncementImage,
  recordAnnouncementMetric,
  pruneAnnouncementMetricKeys,
  listAdminAnnouncements,
  createAdminAnnouncement,
  updateAdminAnnouncement,
  publishOrWithdrawAnnouncement,
  deleteAdminAnnouncement,
  uploadAnnouncementImage,
  getCnbAnnouncementSyncBundle,
  recordAnnouncementCnbSync,
  listAnnouncementTargetDevices,
  adminAnnouncementImage,
  adminEncryptedAnnouncementImage,
  privateAnnouncementImage,
} from './announcements.mjs';
import { adminPage, adminScript, adminStyle } from './ui.mjs';
import {
  publicCommunityGroups,
  listAdminCommunityGroups,
  createAdminCommunityGroup,
  updateAdminCommunityGroup,
  reorderAdminCommunityGroups,
  deleteAdminCommunityGroup,
} from './communityGroups.mjs';
import { pwaManifest, pwaIconSvg, pwaServiceWorker } from './pwa.mjs';
import { tracedEnvironment } from './trace.mjs';
import { routeStageWorkshopQa, stageWorkshopQaConfigured } from './stage-workshop-route.mjs';
import { routeStageWorkshopStable } from './stage-workshop-stable.mjs';
import { routeStageWorkshopStableV2 } from './stage-workshop-stable-v2.mjs';
import { routeStageWorkshopPreview } from './stage-workshop-preview.mjs';
import { verified as workshopVerified } from './security.mjs';
import { authenticateProDevice, formatProEntitlementSnapshot } from './proCards.mjs';
import { enrollDeviceBinding, restoreDeviceBinding, disableDeviceBinding } from './proDeviceBinding.mjs';
const workshopQaDeps = { identity, rate, ipKey, signed, verified:workshopVerified, authenticateProDevice, formatProEntitlementSnapshot };

// feedback-server/src/index.mjs: unified Tingyu Developer Console + public feedback & signed update policy endpoints.
const ADMIN_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob: https://cnb.cool; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

const BETA_ENTITLEMENT_ROUTES = new Set([
  '/api/pro/redeem', '/api/pro/redemptions/redeem', '/api/pro/redemptions', '/api/pro/status', '/api/pro/recover', '/api/pro/unbind',
  '/api/pro/reset-recovery', '/api/pro/promo/status', '/api/pro/promo/claim',
  '/api/ai/tuner', '/api/ai/tuner/status', '/api/ai/palette',
]);

async function route(req, env, trace, ctx) {
  const url = new URL(req.url), p = url.pathname;
  if (p === '/health') return json({ ok: true });
  if (!env.FEEDBACK_READ_TOKEN || !env.FEEDBACK_ADMIN_TOKEN) return json({ error: 'service_not_configured' }, 503);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (p.startsWith('/api/stage-workshop/test/')) return routeStageWorkshopQa(req,env,workshopQaDeps);
  if (p.startsWith('/api/stage-workshop/stable/')) return routeStageWorkshopStable(req, env);
  if (p.startsWith('/api/stage-workshop/stable-v2/') || p.startsWith('/api/stage-workshop/stable-v3/') || p.startsWith('/api/stage-workshop/stable-v4/')) return routeStageWorkshopStableV2(req, env);
  if (p.startsWith('/api/stage-workshop/mobile-preview-v1/') || p === '/api/stage-workshop/mobile-preview-v2/catalog') return routeStageWorkshopPreview(req,env);

  // Public user feedback & signed update policy endpoints (zero impact from admin auth)
  if (p === '/api/feedback/challenge' && req.method === 'GET') return challenge(req, env);
  if (p === '/api/feedback' && req.method === 'POST') return submit(req, env, trace);
  if (p === '/api/feedback/status' && req.method === 'GET') return status(req, env);
  const pubUpd = /^\/api\/public\/update\/([a-z0-9_-]{1,32})$/.exec(p);
  if (pubUpd && req.method === 'GET') return publicUpdatePolicy(req, env, pubUpd[1]);
  if (p === '/api/public/releases/history' && req.method === 'GET') return publicReleaseHistory(req, env, url);
  if (p === '/api/public/announcements' && req.method === 'GET') return publicAnnouncementsFeed(req, env);
  if (p === '/api/public/community-groups' && req.method === 'GET') return publicCommunityGroups(req, env);
  const pubAnnImg = /^\/api\/public\/announcements\/images\/([a-zA-Z0-9._-]{4,80})$/.exec(p);
  if (pubAnnImg && req.method === 'GET') return publicAnnouncementImage(req, env, pubAnnImg[1]);
  if (p === '/api/public/announcements/metrics' && req.method === 'POST') return recordAnnouncementMetric(req, env);
  if (p === '/api/public/telemetry/heartbeat' && req.method === 'POST') return submitTelemetryHeartbeat(req, env);
  if (p === '/api/public/telemetry/update-event' && req.method === 'POST') return submitTelemetryUpdateEvent(req, env);
  if (p === '/api/public/telemetry/listening' && req.method === 'POST') return submitTelemetryListening(req, env);

  // Private Beta invite redemption & device-bound authenticated endpoints (zero public unauthenticated beta exposure)
  if (p === '/api/beta/redeem' && req.method === 'POST') return redeemBetaInvite(req, env);
  if (p === '/api/beta/verify' && req.method === 'POST') return verifyBetaDevice(req, env);
  if (p === '/api/beta/leave' && req.method === 'POST') return leaveBetaProgram(req, env);
  if (p === '/api/beta/policy' && req.method === 'POST') return getPrivateBetaPolicy(req, env, url);
  if (p === '/api/beta/history' && req.method === 'POST') return getPrivateBetaHistory(req, env);
  const privateAnnImage = /^\/api\/beta\/announcements\/images\/([a-zA-Z0-9.%_+=-]{32,2048})$/.exec(p);
  if (privateAnnImage && req.method === 'GET') return privateAnnouncementImage(env, decodeURIComponent(privateAnnImage[1]));
  if (p === '/api/beta/announcements' && req.method === 'POST') return getPrivateBetaAnnouncements(req, env);
  if (p === '/api/beta/download' && (req.method === 'GET' || req.method === 'HEAD')) return downloadPrivateBetaApk(req, env, url);
  if (p === '/api/beta/delta' && (req.method === 'GET' || req.method === 'HEAD')) return downloadPrivateDelta(req, env, url);
  const stableDelta = /^\/api\/public\/update\/stable\/delta\/([A-Za-z0-9._-]{1,96})\/([A-Za-z0-9._-]{1,96})\/([a-f0-9]{64})$/.exec(p);
  if (stableDelta && (req.method === 'GET' || req.method === 'HEAD')) return downloadStableDelta(req, env, stableDelta[1], stableDelta[2], stableDelta[3]);

  // Cloud promote runner endpoints (authenticated by PROMOTE_RUNNER_SECRET or single-job signed APK ticket)
  const runnerMatch = /^\/api\/promote\/runner\/jobs\/([a-zA-Z0-9_-]{1,64})\/(claim|apk|progress|finalize|sync-result|fail)$/.exec(p);
  if (runnerMatch) {
    const [, jobId, action] = runnerMatch;
    if (action === 'apk' && req.method === 'GET') return runnerDownloadPromoteApk(req, env, jobId, url);
    if (action === 'claim' && req.method === 'POST') return runnerClaimPromoteJob(req, env, jobId, url);
    if (action === 'progress' && req.method === 'POST') return runnerUpdatePromoteProgress(req, env, jobId);
    if (action === 'finalize' && req.method === 'POST') return runnerFinalizePromote(req, env, jobId);
    if (action === 'sync-result' && req.method === 'POST') return runnerReportSyncResult(req, env, jobId);
    if (action === 'fail' && req.method === 'POST') return runnerFailPromoteJob(req, env, jobId);
  }

  const announcementJob = /^\/api\/announcements\/runner\/(bundle|report|image\/([a-zA-Z0-9._-]{4,80}))$/.exec(p);
  if (announcementJob) return announcementRunner(req, env, announcementJob[2] ? 'image' : announcementJob[1], announcementJob[2]);

  // Tingyu Sound Pro Stage 3/4 AI Tuner, Pro Card Entitlement & Promo Campaign endpoints
  if (p === '/api/ai/tuner/status' && req.method === 'POST') return getAiTunerStatus(req, env);
  if ((p === '/api/ai/tuner' || p === '/api/ai/palette') && req.method === 'POST') {
    const feature = p === '/api/ai/palette' ? 'palette' : 'tuner';
    const generation = handleAiTunerRequest(req, env, fetch, feature, { coalesceWaitMs: 6000 });
    ctx?.waitUntil?.(generation.then(() => undefined, () => undefined));
    return generation;
  }
  if (p === '/api/pro/redeem' && req.method === 'POST') return redeemProCard(req, env);
  if (p === '/api/pro/redemptions/redeem' && req.method === 'POST') return redeemProCard(req, env, { requireProof: true });
  if (p === '/api/pro/redemptions' && req.method === 'POST') return listProRedemptions(req, env);
  if (p === '/api/pro/recover' && req.method === 'POST') return recoverProAccount(req, env);
  if (p === '/api/pro/products' && req.method === 'GET') return json(await readClientProProducts(env));
  if (p === '/api/pro/device-binding/enroll' && req.method === 'POST') return enrollDeviceBinding(req, env);
  if (p === '/api/pro/device-binding/restore' && req.method === 'POST') return restoreDeviceBinding(req, env);
  if (p === '/api/pro/device-binding/disable' && req.method === 'POST') return disableDeviceBinding(req, env);
  if (p === '/api/pro/status' && req.method === 'POST') return getProStatus(req, env);
  if (p === '/api/pro/unbind' && req.method === 'POST') return unbindProDevice(req, env);
  if (p === '/api/pro/reset-recovery' && req.method === 'POST') return resetProRecoveryCode(req, env);
  if (p === '/api/pro/promo/current' && req.method === 'GET') return getPublicCurrentPromo(req, env);
  if (p === '/api/pro/promo/status' && req.method === 'POST') return getPromoStatusForDevice(req, env);
  if (p === '/api/pro/promo/claim' && req.method === 'POST') return claimPromoCampaign(req, env);

  // Unified Developer Console static assets & PWA shell
  if (p === '/admin' || p === '/admin/app.js' || p === '/admin/app.css' || p === '/admin/drive' || p === '/admin/drive.js') {
    const body = p === '/admin/drive' ? drivePage : p === '/admin/drive.js' ? driveScript : p === '/admin' ? adminPage : p.endsWith('.js') ? adminScript : adminStyle;
    const ct = (p === '/admin' || p === '/admin/drive') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8';
    return new Response(body, {
      headers: {
        'Content-Type': ct,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': ADMIN_CSP,
      },
    });
  }
  if (p === '/admin/manifest.webmanifest' && req.method === 'GET') {
    return new Response(pwaManifest, { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (p === '/admin/icon.svg' && req.method === 'GET') {
    return new Response(pwaIconSvg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (p === '/admin/sw.js' && req.method === 'GET') {
    return new Response(pwaServiceWorker, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/admin', 'X-Content-Type-Options': 'nosniff' } });
  }

  // Admin & Scoped API authentication
  if (p === '/api/admin/login' && req.method === 'POST') {
    if (req.headers.get('Origin') !== url.origin) return json({ error: 'origin_required' }, 403);
    const loginIp = await ipKey(req, env);
    const failKey = 'login_fail:' + loginIp + ':' + Math.floor(Date.now() / 3600000);
    if (!await globalAdmission(env, 'login', 500) || !await rate(env, 'login_adm:' + loginIp + ':' + Math.floor(Date.now() / 3600000), 60, 7200000)) {
      return json({ error: 'rate_limit' }, 429);
    }
    const failRow = await env.DB.prepare('SELECT value FROM counters WHERE key=? AND expires_at>?').bind(failKey, Date.now()).first();
    if (Number(failRow?.value || 0) >= 10) return json({ error: 'rate_limit' }, 429);
    const body = await limitedJson(req, 4096);
    let role;
    let unifiedOwner = false;
    if (typeof body.pairing === 'string' && /^[a-f0-9]{64}$/.test(body.pairing)) {
      role = (await env.DB.prepare('DELETE FROM pairings WHERE hash=? AND expires_at>? RETURNING role').bind(await hash(body.pairing), Date.now()).first())?.role;
    } else {
      unifiedOwner = typeof body.token === 'string' && body.token.length <= 256 && !!env.CONSOLE_OWNER_VERIFIER &&
        await equal(await hash(body.token),env.CONSOLE_OWNER_VERIFIER);
      role = unifiedOwner || await equal(body.token, env.FEEDBACK_ADMIN_TOKEN)
        ? 'admin'
        : await equal(body.token, env.FEEDBACK_READ_TOKEN)
          ? 'read'
          : null;
    }
    if (!role) {
      await rate(env, failKey, 10, 7200000);
      return json({ error: 'unauthorized' }, 401);
    }
    const remember7d = body.remember === true || (typeof body.pairing === 'string' && /^[a-f0-9]{64}$/.test(body.pairing));
    const ttlMs = remember7d ? 7 * 86400_000 : 3600_000;
    const maxAgeSec = Math.floor(ttlMs / 1000);
    return json(
      { role, remember7d },
      200,
      { 'Set-Cookie': 'ty_session=' + await signed({ kind: 'session', role, ...(unifiedOwner ? {scope:'android+drive'} : {}), exp: Date.now() + ttlMs }, env.FEEDBACK_ADMIN_TOKEN) + `; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=${maxAgeSec}` },
    );
  }

  if (p.startsWith('/api/admin/')) {
    const role = await identity(req, env);
    if (!role) return json({ error: 'unauthorized' }, 401);
    if (!['GET', 'HEAD'].includes(req.method) && !req.headers.has('Authorization') && req.headers.get('Origin') !== url.origin) {
      return json({ error: 'origin_required' }, 403);
    }

    if (p.startsWith('/api/admin/drive/')) return forwardDrive(req,env);
    if (req.headers.get('X-Tingyu-Product') === 'drive') return json({error:'product_mismatch'},403);

    const deltaUpload = /^\/api\/admin\/releases\/deltas\/([A-Za-z0-9._-]{1,96})\/([A-Za-z0-9._-]{1,96})$/.exec(p);
    if (deltaUpload && req.method === 'PUT') return uploadReleaseDelta(req,env,deltaUpload[1],deltaUpload[2],role);
    if (deltaUpload && ['GET','HEAD','POST'].includes(req.method)) return reviewReleaseDelta(req,env,deltaUpload[1],deltaUpload[2],role);

    // `prepare` role is strictly isolated to candidate preparation & static node sync reporting
    if (role === 'prepare') {
      if (p === '/api/admin/releases/candidates' && req.method === 'POST') return upsertCandidateRelease(req, env, role);
      if (p === '/api/admin/releases' && req.method === 'GET') return listReleases(url, env);
      if (p === '/api/admin/overview' && req.method === 'GET') return getConsoleOverview(env, url);
      if (p === '/api/admin/policy/sync-report' && req.method === 'POST') return recordExternalNodeSync(req, env, role);
      const betaApkUp = /^\/api\/admin\/beta\/apks\/([a-zA-Z0-9._-]{1,96})$/.exec(p);
      if (betaApkUp && req.method === 'PUT') return uploadPrivateBetaApk(req, env, betaApkUp[1], role);
      return json({ error: 'prepare_role_restricted' }, 403);
    }

    if (p.startsWith('/api/admin/stage-workshop/stable/')) return routeStageWorkshopStable(req, env);
    if (p.startsWith('/api/admin/stage-workshop/stable-v2/')) return routeStageWorkshopStableV2(req, env);
    if (p.startsWith('/api/admin/stage-workshop/mobile-preview-v1/')) return routeStageWorkshopPreview(req,env);
    if (p.startsWith('/api/admin/stage-workshop/test/')) {
      if (role !== 'admin') return json({error:'admin_required'},403);
      if (req.headers.get('X-Tingyu-Product') !== 'android') return json({error:'product_mismatch'},403);
      return routeStageWorkshopQa(req,env,workshopQaDeps);
    }

    // The unified management read layer reuses existing authentication and does not grant
    // any new product scope. Explicit product=all/drive is available only to the console owner.
    const unified = /^\/api\/admin\/unified\/(overview|trends|feedback|diagnostics|issues|announcements|entitlements|releases|release-ops)$/.exec(p);
    if (unified && req.method === 'GET') {
      const product = url.searchParams.get('product') || 'all';
      if (!['all','android','drive'].includes(product)) return json({error:'invalid_product'},400);
      if (product !== 'android' && !await hasDriveAccess(req,env)) return json({error:'drive_scope_required'},403);
      if (unified[1] === 'releases') return getUnifiedReleases(req,env,product);
      if (unified[1] === 'release-ops') return getUnifiedReleaseOps(req,env,product,role);
      return getUnifiedReadModel(req,env,unified[1],role);
    }

    if (p === '/api/admin/session' && req.method === 'GET') {
      return json({
        role,
        driveAccess: await hasDriveAccess(req,env),
        remotePublishReady: Boolean(env.UPDATE_SIGNING_PRIVATE_KEY_JWK && env.RELEASE_PUBLISH_SECRET),
        ...(role === 'admin' && stageWorkshopQaConfigured(env) ? {stageWorkshopQaEnabled:true} : {}),
      });
    }
    if (p === '/api/admin/pairings' && req.method === 'POST') {
      if (role !== 'admin') return json({ error: 'admin_required' }, 403);
      const body = await limitedJson(req, 512);
      if (!['admin', 'read'].includes(body.role)) return json({ error: 'invalid_role' }, 400);
      if (!await globalAdmission(env, 'pairing', 20)) return json({ error: 'rate_limit' }, 429);
      const code = random();
      await env.DB.prepare('INSERT INTO pairings(hash,role,expires_at) VALUES(?,?,?)').bind(await hash(code), body.role, Date.now() + 300000).run();
      return json({ url: url.origin + '/admin#pairing=' + code, expiresIn: 300 });
    }
    if (p === '/api/admin/logout' && req.method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': 'ty_session=; HttpOnly; Secure; SameSite=Strict; Path=/api/admin; Max-Age=0' });
    }
    if (p === '/api/admin/settings' && req.method === 'PATCH') {
      if (role !== 'admin') return json({ error: 'admin_required' }, 403);
      const d = await limitedJson(req, 512);
      if (typeof d.uploadsEnabled !== 'boolean' || Object.keys(d).length !== 1) return json({ error: 'invalid_settings' }, 400);
      await env.DB.prepare("UPDATE settings SET value=? WHERE key='uploads_enabled'").bind(String(d.uploadsEnabled)).run();
      return json({ uploadsEnabled: d.uploadsEnabled, configEnabled: env.UPLOADS_ENABLED === 'true' });
    }

    // Console overview, operations telemetry, releases, policies, download nodes, and immutable audit logs
    if (p === '/api/admin/overview' && req.method === 'GET') return getConsoleOverview(env, url);
    if (p === '/api/admin/telemetry/summary' && req.method === 'GET') return getAdminTelemetrySummary(url, env);
    if (p === '/api/admin/telemetry/listening' && req.method === 'GET') return getAdminTelemetryListening(url, env);
    if (p === '/api/admin/telemetry/config' && req.method === 'PATCH') return updateAdminTelemetryConfig(req, env, role);
    if (p === '/api/admin/downloads/sync' && req.method === 'POST') {
      if (role !== 'admin') return json({ error: 'admin_required' }, 403);
      const syncResult = await syncOfficialDownloadCounts(env, { force: true });
      clearEnvTelemetryCaches(env);
      return json({ ok: true, ...syncResult });
    }
    if (p === '/api/admin/nodes/probe-all' && req.method === 'POST') {
      if (role !== 'admin') return json({ error: 'admin_required' }, 403);
      const probed = await probeAllActiveNodes(env, { force: true });
      const downloads = await syncOfficialDownloadCounts(env, { force: true });
      clearEnvTelemetryCaches(env);
      return json({ ok: true, items: probed, downloads });
    }
    if (p === '/api/admin/releases' && req.method === 'GET') return listReleases(url, env);
    if (p === '/api/admin/releases/candidates' && req.method === 'POST') return upsertCandidateRelease(req, env, role);
    const relReviewMatch = /^\/api\/admin\/releases\/([a-zA-Z0-9._-]{1,96})$/.exec(p);
    if (relReviewMatch && req.method === 'PATCH') return updateReleaseReview(req, env, relReviewMatch[1], role);
    const relPublishMatch = /^\/api\/admin\/releases\/([a-zA-Z0-9._-]{1,96})\/publish$/.exec(p);
    if (relPublishMatch && req.method === 'POST') {
      // Browser claims about package/signature are not trusted APK verification.
      if (!req.headers.has('Authorization')) return json({error:'local_apk_verification_required'},409);
      return publishApprovedRelease(req, env, relPublishMatch[1], role);
    }
    const relWithdrawMatch = /^\/api\/admin\/releases\/([a-zA-Z0-9._-]{1,96})\/withdraw$/.exec(p);
    if (relWithdrawMatch && req.method === 'POST') {
      if (!req.headers.has('Authorization')) return json({error:'local_apk_verification_required'},409);
      return withdrawPublishedRelease(req, env, relWithdrawMatch[1], role);
    }
    if (p === '/api/admin/nodes/probe' && req.method === 'POST') return probeReleaseNodes(req, env, role);
    const policyMutMatch = /^\/api\/admin\/policy\/([a-z0-9_-]{1,32})\/(pause|unlock|adjust|renew)$/.exec(p);
    if (policyMutMatch && req.method === 'POST') return mutateChannelPolicy(req, env, policyMutMatch[1], policyMutMatch[2], role);
    if (p === '/api/admin/policy/sync-report' && req.method === 'POST') return recordExternalNodeSync(req, env, role);
    if (p === '/api/admin/audit' && req.method === 'GET') return listAuditLogs(url, env);

    // Private Beta management endpoints
    if (p === '/api/admin/beta/overview' && req.method === 'GET') return getAdminBetaOverview(env);
    if (p === '/api/admin/beta/vault-source' && req.method === 'GET') return role === 'admin' ? getBetaVaultSource(env) : json({ error: 'admin_required' }, 403);
    if (p === '/api/admin/beta/invites' && req.method === 'POST') return createAdminBetaInvite(req, env, role);

    // Operational Announcements & Rich-Text Images
    if (p === '/api/admin/announcements' && req.method === 'GET') return listAdminAnnouncements(env, role);
    if (p === '/api/admin/announcements/target-devices' && req.method === 'GET') return listAnnouncementTargetDevices(env, role);
    const encryptedAnnImage = /^\/api\/admin\/announcements\/encrypted-images\/([a-zA-Z0-9._-]{4,80})$/.exec(p);
    if (encryptedAnnImage && req.method === 'GET') return adminEncryptedAnnouncementImage(env, encryptedAnnImage[1], role);
    const adminAnnImage = /^\/api\/admin\/announcements\/images\/([a-zA-Z0-9._-]{4,80})$/.exec(p);
    if (adminAnnImage && req.method === 'GET') return adminAnnouncementImage(env, adminAnnImage[1], role);
    if (p === '/api/admin/announcements' && req.method === 'POST') return createAdminAnnouncement(req, env, role);
    if (p === '/api/admin/announcements/images' && req.method === 'POST') return uploadAnnouncementImage(req, env, role);
    if (p === '/api/admin/announcements/cnb-bundle' && req.method === 'GET') return role === 'admin' ? getCnbAnnouncementSyncBundle(env, url.origin) : json({ error: 'admin_required' }, 403);
    if (p === '/api/admin/announcements/sync-cnb' && req.method === 'POST') {
      if (role !== 'admin') return json({ error: 'admin_required' }, 403);
      const syncStatus = await dispatchAnnouncementSync(env, true);
      return json({ status: syncStatus });
    }
    if (p === '/api/admin/announcements/sync-report' && req.method === 'POST') return recordAnnouncementCnbSync(req, env, role);
    const annActionMatch = /^\/api\/admin\/announcements\/([a-zA-Z0-9_-]{4,64})\/(publish|withdraw)$/.exec(p);
    if (annActionMatch && req.method === 'POST') return publishOrWithdrawAnnouncement(req, env, annActionMatch[1], annActionMatch[2], role);
    const annItemMatch = /^\/api\/admin\/announcements\/([a-zA-Z0-9_-]{4,64})$/.exec(p);
    if (annItemMatch && req.method === 'PATCH') return updateAdminAnnouncement(req, env, annItemMatch[1], role);
    if (annItemMatch && req.method === 'DELETE') return deleteAdminAnnouncement(env, annItemMatch[1], role);

    // Community QQ Groups management endpoints
    if (p === '/api/admin/community-groups' && req.method === 'GET') return listAdminCommunityGroups(env);
    if (p === '/api/admin/community-groups' && req.method === 'POST') return createAdminCommunityGroup(req, env, role);
    if (p === '/api/admin/community-groups/reorder' && req.method === 'POST') return reorderAdminCommunityGroups(req, env, role);
    const cgItemMatch = /^\/api\/admin\/community-groups\/([a-zA-Z0-9_-]{2,64})$/.exec(p);
    if (cgItemMatch && req.method === 'PATCH') return updateAdminCommunityGroup(req, env, cgItemMatch[1], role);
    if (cgItemMatch && req.method === 'DELETE') return deleteAdminCommunityGroup(env, cgItemMatch[1], role);
    const betaInviteCancel = /^\/api\/admin\/beta\/invites\/([a-zA-Z0-9_-]{1,64})\/cancel$/.exec(p);
    if (betaInviteCancel && req.method === 'POST') return cancelAdminBetaInvite(env, betaInviteCancel[1], role);
    if (p === '/api/admin/beta/devices/revoke-testers' && req.method === 'POST') return revokeAllTesters(req, env, role);
    const betaDevUpd = /^\/api\/admin\/beta\/devices\/([a-zA-Z0-9_-]{1,64})$/.exec(p);
    if (betaDevUpd && req.method === 'PATCH') return updateAdminBetaDevice(req, env, betaDevUpd[1], role);
    const betaDevRevoke = /^\/api\/admin\/beta\/devices\/([a-zA-Z0-9_-]{1,64})\/revoke$/.exec(p);
    if (betaDevRevoke && req.method === 'POST') return revokeAdminBetaDevice(req, env, betaDevRevoke[1], role);
    const betaApkUp = /^\/api\/admin\/beta\/apks\/([a-zA-Z0-9._-]{1,96})$/.exec(p);
    if (betaApkUp && req.method === 'PUT') return uploadPrivateBetaApk(req, env, betaApkUp[1], role);

    // Private Beta One-Click Promote to Stable (cloud streaming workflow)
    if (p === '/api/admin/beta/promote/candidates' && req.method === 'GET') return getPromoteCandidates(env);
    if (p === '/api/admin/beta/promote/jobs' && req.method === 'GET') return listPromoteJobs(env);
    const promJobMatch = /^\/api\/admin\/beta\/promote\/jobs\/([a-zA-Z0-9_-]{1,64})$/.exec(p);
    if (promJobMatch && req.method === 'GET') return getPromoteJobDetail(env, promJobMatch[1]);
    const promRetryMatch = /^\/api\/admin\/beta\/promote\/jobs\/([a-zA-Z0-9_-]{1,64})\/retry-sync$/.exec(p);
    if (promRetryMatch && req.method === 'POST') return retryPromoteStaticSync(req, env, promRetryMatch[1], role);
    if (p === '/api/admin/beta/promote' && req.method === 'POST') return startBetaPromoteJob(req, env, role);

    // Tingyu Sound Pro Admin Console endpoints
    if (p === '/api/admin/pro/products' && req.method === 'GET') return json(await readProProducts(env));
    if (p === '/api/admin/pro/products' && req.method === 'PATCH') return updateProProducts(req, env, role);
    if (p === '/api/admin/pro/overview' && req.method === 'GET') return getAdminProOverview(env, url);
    if (p === '/api/admin/pro/ai-config' && req.method === 'PATCH') return updateAdminProAiConfig(req, env, role);
    if (p === '/api/admin/pro/test-connectivity' && req.method === 'POST') return adminTestProConnectivity(env, role);
    if (p === '/api/admin/pro/cards' && req.method === 'GET') return listAdminProCards(env, url);
    if (p === '/api/admin/pro/cards/batch' && req.method === 'POST') return createAdminProCardsBatch(req, env, role);
    if (p === '/api/admin/pro/cards/batch-mutate' && req.method === 'POST') return batchMutateAdminProCards(req, env, role);
    const proCardMut = /^\/api\/admin\/pro\/cards\/([a-zA-Z0-9_-]{1,64})\/(disable|revoke)$/.exec(p);
    if (proCardMut && req.method === 'POST') return mutateAdminProCardStatus(env, proCardMut[1], proCardMut[2], role);
    if (p === '/api/admin/pro/accounts' && req.method === 'GET') return listAdminProAccounts(env, url);
    const proAccTester = /^\/api\/admin\/pro\/accounts\/([a-zA-Z0-9_-]{1,64})\/tester$/.exec(p);
    if (proAccTester && req.method === 'POST') return setAdminProInternalTester(req, env, proAccTester[1], role);
    const proAccAdjust = /^\/api\/admin\/pro\/accounts\/([a-zA-Z0-9_-]{1,64})\/adjust$/.exec(p);
    if (proAccAdjust && req.method === 'POST') return adjustAdminProAccount(req, env, proAccAdjust[1], role);
    const proAccStatus = /^\/api\/admin\/pro\/accounts\/([a-zA-Z0-9_-]{1,64})\/status$/.exec(p);
    if (proAccStatus && req.method === 'POST') return setAdminProAccountStatus(req, env, proAccStatus[1], role);
    const proAccResetRec = /^\/api\/admin\/pro\/accounts\/([a-zA-Z0-9_-]{1,64})\/reset-recovery$/.exec(p);
    if (proAccResetRec && req.method === 'POST') return adminResetProRecoveryCode(env, proAccResetRec[1], role, req);
    const proDevUnbind = /^\/api\/admin\/pro\/devices\/([a-zA-Z0-9_-]{1,64})\/unbind$/.exec(p);
    if (proDevUnbind && req.method === 'POST') return adminUnbindProDevice(env, proDevUnbind[1], role);
    if (p === '/api/admin/pro/requests' && req.method === 'GET') return listAdminProRequests(env, url);

    // Tingyu Sound Pro Promo Campaigns Admin endpoints
    if (p === '/api/admin/pro/promos' && req.method === 'GET') return listAdminPromoCampaigns(env);
    if (p === '/api/admin/pro/promos' && req.method === 'POST') return saveAdminPromoCampaign(req, env, role, null);
    const promoClaimsMatch = /^\/api\/admin\/pro\/promos\/([a-zA-Z0-9_-]{1,64})\/claims$/.exec(p);
    if (promoClaimsMatch && req.method === 'GET') return listAdminPromoClaims(env, promoClaimsMatch[1], url);
    const promoDraftMatch = /^\/api\/admin\/pro\/promos\/([a-zA-Z0-9_-]{1,64})\/announcement-draft$/.exec(p);
    if (promoDraftMatch && req.method === 'POST') return createPromoAnnouncementDraft(req, env, promoDraftMatch[1], role);
    const promoActionMatch = /^\/api\/admin\/pro\/promos\/([a-zA-Z0-9_-]{1,64})\/(publish|pause|resume|end|stop_claims|resume_claims|stop_ai|resume_ai|enable_preview|disable_preview)$/.exec(p);
    if (promoActionMatch && req.method === 'POST') return mutateAdminPromoCampaign(env, promoActionMatch[1], promoActionMatch[2], role);
    const promoEditMatch = /^\/api\/admin\/pro\/promos\/([a-zA-Z0-9_-]{1,64})$/.exec(p);
    if (promoEditMatch && req.method === 'PATCH') return saveAdminPromoCampaign(req, env, role, promoEditMatch[1]);
    const promoClaimRevokeMatch = /^\/api\/admin\/pro\/promo-claims\/([a-zA-Z0-9_-]{1,64})\/revoke$/.exec(p);
    if (promoClaimRevokeMatch && req.method === 'POST') return revokeAdminPromoClaim(env, promoClaimRevokeMatch[1], role);

    // Feedback & Issue endpoints (100% backward compatible + release linkage)
    if (p === '/api/admin/stats' && req.method === 'GET') return stats(env);
    if (p === '/api/admin/issues' && req.method === 'GET') return issues(url, env);
    const issueNoteMatch = /^\/api\/admin\/issues\/([a-f0-9]{16,80})\/note$/.exec(p);
    if (issueNoteMatch && req.method === 'PATCH') return updateIssueReleaseNote(req, env, issueNoteMatch[1], role);
    if (p === '/api/admin/feedback' && req.method === 'GET') return list(url, env);
    const fbLinkMatch = /^\/api\/admin\/feedback\/(TY-[a-f0-9-]{36})\/link$/.exec(p);
    if (fbLinkMatch && req.method === 'PATCH') return updateFeedbackReleaseLink(req, env, fbLinkMatch[1], role);
    const m = /^\/api\/admin\/feedback\/(TY-[a-f0-9-]{36})(\/log)?$/.exec(p);
    if (m && ['GET', 'PATCH'].includes(req.method) && !(m[2] && req.method === 'PATCH')) {
      return detail(req, env, m[1], !!m[2], role);
    }
  }
  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const started = Date.now(), url = new URL(req.url), tracked = ['/api/feedback', '/api/feedback/challenge'].includes(url.pathname);
    if (env.TINGYU_ENTITLEMENTS_PREVIEW === 'true') {
      if (req.method === 'GET' && url.pathname === '/api/pro/beta-health') {
        return json({ ok: true, redemptions: true, palette: true });
      }
      if (req.method !== 'POST' || !BETA_ENTITLEMENT_ROUTES.has(url.pathname)) return json({ error: 'not_found' }, 404);
    }
    const trace = {
      kind: 'feedback-request',
      requestId: crypto.randomUUID(),
      stage: 'admission',
      host: ['feedback.20262000.xyz', 'tingyu-feedback-api.2473297053.workers.dev'].includes(url.hostname) ? url.hostname : 'other',
      route: url.pathname,
      bytes: 0,
      d1Ms: 0,
      r2Ms: 0,
    };
    let response;
    try {
      response = await route(req, tracked ? tracedEnvironment(env, trace) : env, trace, ctx);
    } catch (e) {
      const safe = ['invalid_category', 'unsafe_or_unknown_fields', 'description_required', 'log_too_large', 'body_too_large', 'json_only_archives_rejected', 'empty_body', 'invalid_json'];
      const code = safe.includes(e?.message) ? e.message : ['d1_unavailable', 'r2_unavailable'].includes(e?.message) ? e.message : 'request_failed';
      if (isD1QuotaError(e)) {
        if (url.pathname === '/api/public/telemetry/heartbeat' || url.pathname === '/api/public/telemetry/listening') {
          response = json({ ok: true, accepted: false, throttleMode: 'paused_quota_guard', nextIntervalSec: 3600 });
        } else if (url.pathname === '/api/public/telemetry/update-event') {
          response = json({ ok: true, accepted: false });
        } else {
          response = json({ error: 'd1_unavailable' }, 503, { 'Retry-After': '900' });
        }
      } else {
        response = json({ error: code }, safe.includes(code) ? 400 : 503);
      }
    }
    const annWrite = ['POST', 'PATCH'].includes(req.method)
      && /^\/api\/admin\/announcements(?:\/ann-[a-zA-Z0-9_-]+(?:\/(?:publish|withdraw))?)?$/.test(url.pathname);
    if (ctx && response.ok && annWrite && env.GITHUB_DISPATCH_TOKEN) {
      ctx.waitUntil(response.clone().json().then(data => {
        if (data.distribution?.cloudflare === 'signed' && data.distribution.cnb !== 'synced') return dispatchAnnouncementSync(env);
      }).catch(() => {}));
    }
    if (tracked) {
      response.headers.set('X-Feedback-Request-ID', trace.requestId);
      response.headers.set('X-Feedback-Stage', trace.stage);
      if (response.status === 429) response.headers.set('Retry-After', '3600');
      trace.status = response.status;
      trace.elapsedMs = Date.now() - started;
      if (response.status >= 400) {
        try { trace.code = (await response.clone().json()).error ?? 'request_failed'; } catch { trace.code = 'request_failed'; }
      } else trace.code = 'ok';
      console.log(JSON.stringify(trace));
    }
    const origin = req.headers.get('Origin');
    if (['https://localhost', 'http://localhost', 'capacitor://localhost'].includes(origin)) {
      response.headers.set('Access-Control-Allow-Origin', origin);
      response.headers.set('Vary', 'Origin');
      response.headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      response.headers.set('Access-Control-Allow-Headers', 'Content-Type,Idempotency-Key,X-Feedback-Status-Token,X-Feedback-Challenge,X-Feedback-Proof');
    }
    response.headers.set('Access-Control-Expose-Headers', 'CF-Ray,X-Feedback-Request-ID,X-Feedback-Stage,Retry-After');
    return response;
  },
  async scheduled(controller, env) {
    if (env.TINGYU_ENTITLEMENTS_PREVIEW === 'true') return;
    // Dedup keys include the UTC day. Delayed expiry does not affect current metrics.
    const scheduledAt = new Date(controller.scheduledTime);
    if (scheduledAt.getUTCHours() % 6 === 0 && scheduledAt.getUTCMinutes() === 0) {
      try { await pruneAnnouncementMetricKeys(env); } catch (e) { console.error('prune_ann_metrics_failed', e?.message); }
    }
    try { await env.TELEMETRY_PRESENCE?.getByName('active').prune(); } catch (e) { console.error('telemetry_presence_prune_failed', e?.message); }
    try { await dispatchAnnouncementSync(env); } catch (e) { console.error('announcement_cnb_dispatch_failed', e?.message); }
    try { await cleanup(env); } catch (e) { console.error('cleanup_failed', e?.message); }
    try { await probeAllActiveNodes(env, { force: false }); } catch (e) { console.error('probe_nodes_failed', e?.message); }
    try { await syncOfficialDownloadCounts(env, { force: false }); } catch (e) { console.error('sync_downloads_failed', e?.message); }
    try { await rollupAndPruneTelemetry(env); } catch (e) { console.error('telemetry_rollup_failed', e?.message); }
  },
};
