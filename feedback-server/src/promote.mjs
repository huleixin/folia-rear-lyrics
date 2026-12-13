import { scrubText } from '../../src/services/feedback/schema.mjs';
import {
    TINGYU_APP_ID,
    DEFAULT_OFFLINE_GRACE_HOURS,
    signUpdateManifest,
    validateRichTextDoc,
    richTextToPlainText,
} from '../../shared/updateProtocol.mjs';
import { json, equal, limitedJson, signed, verified } from './security.mjs';
import {
    EXPECTED_APK_CERT_SHA256,
    computeApprovalDigest,
    appendAuditLog,
    getSigningCredentials,
    verifyHighPrivilegeAuth,
    probeApkDownloadUrl,
} from './releases.mjs';

// feedback-server/src/promote.mjs
// 私有内测一键转正式版：可行性校验、R2 待转正保护、云端受控任务锁定、GitHub Actions 调度与正式策略签发。

const DEFAULT_GITHUB_REPO = 'huleixin/folia-rear-lyrics';
const DEFAULT_PROMOTE_WORKFLOW = 'promote-release.yml';
const DEFAULT_WORKFLOW_REF = 'main';
const RUNNER_TICKET_TTL_MS = 20 * 60_000;

export const ACTIVE_PROMOTE_STATUSES = [
    'queued',
    'verifying_apk',
    'uploading_cnb',
    'uploading_github',
    'verifying_nodes',
    'publishing_policy',
    'syncing_static',
];

function parseJsonSafe(raw, fallback) {
    try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

export function getCloudPromoteReadiness(env) {
    const missing = [];
    if (!getSigningCredentials(env)) {
        if (!env.UPDATE_SIGNING_PRIVATE_KEY_JWK) missing.push('UPDATE_SIGNING_PRIVATE_KEY_JWK');
        if (!env.RELEASE_PUBLISH_SECRET) missing.push('RELEASE_PUBLISH_SECRET');
    }
    if (!env.GITHUB_DISPATCH_TOKEN) missing.push('GITHUB_DISPATCH_TOKEN');
    if (!env.PROMOTE_RUNNER_SECRET) missing.push('PROMOTE_RUNNER_SECRET');
    return {
        ready: missing.length === 0,
        missing,
        githubRepo: env.GITHUB_REPO || DEFAULT_GITHUB_REPO,
        workflowFile: env.GITHUB_PROMOTE_WORKFLOW || DEFAULT_PROMOTE_WORKFLOW,
        workflowRef: env.GITHUB_WORKFLOW_REF || DEFAULT_WORKFLOW_REF,
    };
}

function formatPromoteJob(row) {
    if (!row) return null;
    return {
        id: row.id,
        sourceReleaseId: row.source_release_id,
        targetReleaseId: row.target_release_id,
        targetChannel: row.target_channel,
        versionName: row.version_name,
        versionCode: row.version_code,
        apkSha256: row.apk_sha256,
        apkSizeBytes: row.apk_size_bytes,
        gitCommit: row.git_commit || '',
        releaseNotes: row.release_notes || '',
        forceUpdate: Boolean(row.force_update),
        minSupportedVersionCode: row.min_supported_version_code,
        syncTesting: Boolean(row.sync_testing),
        approvedDigest: row.approved_digest || '',
        authorizedByAdmin: Boolean(row.authorized_by_admin),
        authorizedAt: row.authorized_at || 0,
        status: row.status,
        currentStep: row.current_step,
        steps: parseJsonSafe(row.steps_json, {}),
        cnbTag: row.cnb_tag || '',
        cnbReleaseId: row.cnb_release_id || '',
        downloadUrls: parseJsonSafe(row.download_urls_json, []),
        policyRevision: row.policy_revision || 0,
        errorCode: row.error_code || '',
        errorMessage: row.error_message || '',
        runnerRunUrl: row.runner_run_url || '',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        completedAt: row.completed_at || 0,
        isActive: ACTIVE_PROMOTE_STATUSES.includes(row.status),
    };
}

function evaluateBetaFeasibility(betaRow, apkObj, stableRow, readiness) {
    const reasons = [];
    if (!betaRow || betaRow.channel !== 'private_beta') {
        reasons.push('仅支持从 private_beta 私有内测版本转正');
    }
    if (betaRow && betaRow.status !== 'published') {
        reasons.push(`当前内测版本状态为 ${betaRow.status}，请先完成私有内测发布`);
    }
    if (!apkObj) {
        reasons.push('受保护 R2 存储中未找到该版本的有效 APK 对象');
    } else {
        if (apkObj.sha256 !== String(betaRow?.sha256 || '').toLowerCase()) {
            reasons.push('R2 APK 摘要与内测版本记录不一致');
        }
        if (Number(apkObj.size_bytes) !== Number(betaRow?.apk_size_bytes) || Number(apkObj.size_bytes) < 1024 * 1024) {
            reasons.push('R2 APK 文件大小异常或与元数据不一致');
        }
    }
    if (String(betaRow?.apk_cert_sha256 || '').toLowerCase() !== EXPECTED_APK_CERT_SHA256) {
        reasons.push('APK 签名证书指纹与正式发布证书不一致');
    }
    if (stableRow && Number(betaRow?.version_code || 0) <= Number(stableRow.version_code || 0)) {
        reasons.push(`版本号 (${betaRow?.version_code}) 未高于当前正式版 (${stableRow.version_code})，违反单调递增要求`);
    }
    if (!readiness.ready) {
        reasons.push(`云端转正执行环境未就绪（缺少：${readiness.missing.join(', ')}）`);
    }
    return {
        feasible: reasons.length === 0,
        reasons,
        apkAvailable: Boolean(apkObj),
        certMatched: String(betaRow?.apk_cert_sha256 || '').toLowerCase() === EXPECTED_APK_CERT_SHA256,
        monotonicOk: !stableRow || Number(betaRow?.version_code || 0) > Number(stableRow.version_code || 0),
        cloudRunnerReady: readiness.ready,
    };
}

async function dispatchGitHubPromoteWorkflow(env, { jobId, mode = 'promote' }) {
    const repo = env.GITHUB_REPO || DEFAULT_GITHUB_REPO;
    const workflow = env.GITHUB_PROMOTE_WORKFLOW || DEFAULT_PROMOTE_WORKFLOW;
    const ref = env.GITHUB_WORKFLOW_REF || DEFAULT_WORKFLOW_REF;
    const url = `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`;
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'User-Agent': 'Tingyu-CloudPromote/1.0',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
            ref,
            inputs: {
                job_id: String(jobId),
                mode: String(mode),
            },
        }),
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        return { ok: false, status: res.status, detail: text.slice(0, 240) };
    }
    return { ok: true };
}

async function releaseR2ProtectIfIdle(env, releaseId) {
    if (!releaseId) return;
    const active = await env.DB.prepare(
        `SELECT id FROM promote_jobs WHERE source_release_id=? AND status IN (${ACTIVE_PROMOTE_STATUSES.map(() => '?').join(',')}) LIMIT 1`,
    ).bind(releaseId, ...ACTIVE_PROMOTE_STATUSES).first();
    if (!active) {
        await env.DB.prepare('UPDATE beta_apk_objects SET protected_for_promote=0 WHERE release_id=?').bind(releaseId).run();
    }
}

async function authenticateRunner(req, env) {
    if (!env.PROMOTE_RUNNER_SECRET) {
        return { ok: false, status: 503, error: 'promote_runner_not_configured' };
    }
    const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '').trim() || '';
    if (!(await equal(token, env.PROMOTE_RUNNER_SECRET))) {
        return { ok: false, status: 403, error: 'runner_unauthorized' };
    }
    return { ok: true };
}

// ======================= Admin Endpoints =======================

export async function getPromoteCandidates(env) {
    const readiness = getCloudPromoteReadiness(env);
    const stableRow = await env.DB.prepare(
        "SELECT * FROM releases WHERE channel='stable' AND status='published' ORDER BY version_code DESC, published_at DESC LIMIT 1",
    ).first();

    const betaRows = (await env.DB.prepare(
        "SELECT * FROM releases WHERE channel='private_beta' ORDER BY version_code DESC, updated_at DESC LIMIT 40",
    ).all()).results;
    const apkRows = (await env.DB.prepare('SELECT * FROM beta_apk_objects ORDER BY uploaded_at DESC').all()).results;
    const apkByReleaseId = new Map(apkRows.map(a => [a.release_id, a]));

    const candidates = [];
    for (const r of betaRows) {
        const apk = apkByReleaseId.get(r.id) || null;
        if (!apk && r.status !== 'published') continue;
        const feasibility = evaluateBetaFeasibility(r, apk, stableRow, readiness);
        candidates.push({
            id: r.id,
            versionName: r.version_name,
            versionCode: r.version_code,
            status: r.status,
            gitCommit: r.git_commit || '',
            apkSizeBytes: r.apk_size_bytes,
            sha256: r.sha256,
            apkCertSha256: r.apk_cert_sha256,
            minSdk: r.min_sdk,
            abis: parseJsonSafe(r.abis_json, ['arm64-v8a', 'armeabi-v7a']),
            releaseNotes: r.release_notes || '',
            forceUpdate: Boolean(r.force_update),
            minSupportedVersionCode: r.min_supported_version_code,
            publishedAt: r.published_at || 0,
            createdAt: r.created_at || 0,
            apkObject: apk ? {
                r2Key: apk.r2_key,
                sha256: apk.sha256,
                sizeBytes: apk.size_bytes,
                uploadedAt: apk.uploaded_at,
                protectedForPromote: Boolean(apk.protected_for_promote),
            } : null,
            feasibility,
        });
    }

    const recentJobs = (await env.DB.prepare(
        'SELECT * FROM promote_jobs ORDER BY created_at DESC LIMIT 15',
    ).all()).results.map(formatPromoteJob);

    return json({
        ok: true,
        cloudPromoteReady: readiness.ready,
        missingCloudSecrets: readiness.missing,
        currentStable: stableRow ? {
            id: stableRow.id,
            versionName: stableRow.version_name,
            versionCode: stableRow.version_code,
            publishedAt: stableRow.published_at,
            gitCommit: stableRow.git_commit || '',
            sha256: stableRow.sha256,
        } : null,
        candidates,
        recentJobs,
    });
}

export async function listPromoteJobs(env) {
    const rows = (await env.DB.prepare('SELECT * FROM promote_jobs ORDER BY created_at DESC LIMIT 30').all()).results;
    return json({ ok: true, items: rows.map(formatPromoteJob) });
}

export async function getPromoteJobDetail(env, jobId) {
    const row = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!row) return json({ error: 'promote_job_not_found' }, 404);
    return json({ ok: true, job: formatPromoteJob(row) });
}

export async function startBetaPromoteJob(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 16384);

    if (body.confirmRealDeviceTested !== true) {
        return json({ error: 'real_device_test_confirmation_required' }, 400);
    }

    const auth = await verifyHighPrivilegeAuth(req, env, body);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    const readiness = getCloudPromoteReadiness(env);
    if (!readiness.ready) {
        return json({
            error: 'cloud_promote_not_configured',
            missing: readiness.missing,
        }, 503);
    }

    const sourceReleaseId = String(body.sourceReleaseId || '').trim();
    if (!sourceReleaseId) return json({ error: 'source_release_id_required' }, 400);

    const idempotencyKey = String(body.idempotencyKey || '').trim().slice(0, 96);
    if (idempotencyKey) {
        const dup = await env.DB.prepare(
            'SELECT * FROM promote_jobs WHERE idempotency_key=? ORDER BY created_at DESC LIMIT 1',
        ).bind(idempotencyKey).first();
        if (dup) {
            return json({ ok: true, deduplicated: true, job: formatPromoteJob(dup) }, 200);
        }
    }

    // 防止并发转正任务冲突
    const activeJob = await env.DB.prepare(
        `SELECT * FROM promote_jobs WHERE status IN (${ACTIVE_PROMOTE_STATUSES.map(() => '?').join(',')}) ORDER BY created_at DESC LIMIT 1`,
    ).bind(...ACTIVE_PROMOTE_STATUSES).first();
    if (activeJob) {
        return json({
            error: 'promote_job_in_progress',
            activeJobId: activeJob.id,
            job: formatPromoteJob(activeJob),
        }, 409);
    }

    const betaRow = await env.DB.prepare('SELECT * FROM releases WHERE id=?').bind(sourceReleaseId).first();
    if (!betaRow || betaRow.channel !== 'private_beta') {
        return json({ error: 'private_beta_release_not_found' }, 404);
    }
    if (betaRow.status !== 'published') {
        return json({ error: 'private_beta_release_not_published' }, 409);
    }

    const apkObj = await env.DB.prepare('SELECT * FROM beta_apk_objects WHERE release_id=?').bind(sourceReleaseId).first();
    const stableRow = await env.DB.prepare(
        "SELECT * FROM releases WHERE channel='stable' AND status='published' ORDER BY version_code DESC, published_at DESC LIMIT 1",
    ).first();

    const feasibility = evaluateBetaFeasibility(betaRow, apkObj, stableRow, readiness);
    if (!feasibility.feasible) {
        return json({
            error: 'promote_feasibility_check_failed',
            reasons: feasibility.reasons,
        }, 409);
    }

    // 实时确认 R2 实体可读
    const r2Head = await env.LOGS_BUCKET.get(apkObj.r2_key, { range: { offset: 0, length: 1 } });
    if (!r2Head) {
        return json({ error: 'private_beta_r2_object_unreachable' }, 502);
    }
    try { await r2Head.body?.cancel(); } catch { /* ignore */ }

    const releaseNotes = body.releaseNotes !== undefined
        ? scrubText(String(body.releaseNotes)).trim().slice(0, 8000)
        : String(betaRow.release_notes || '').trim();
    if (!releaseNotes) {
        return json({ error: 'release_notes_required' }, 400);
    }
    const forceUpdate = body.forceUpdate !== undefined ? Boolean(body.forceUpdate) : Boolean(betaRow.force_update);
    const minSupported = body.minSupportedVersionCode !== undefined
        ? Number(body.minSupportedVersionCode)
        : (forceUpdate ? betaRow.version_code : 1);
    if (!Number.isInteger(minSupported) || minSupported < 1 || minSupported > betaRow.version_code) {
        return json({ error: 'invalid_min_supported_version_code' }, 400);
    }
    const syncTesting = Boolean(body.syncTesting);

    const targetReleaseId = `rel-stable-${betaRow.version_name}-${betaRow.version_code}`;
    const existingStableTarget = await env.DB.prepare('SELECT id, status FROM releases WHERE id=?').bind(targetReleaseId).first();
    if (existingStableTarget?.status === 'published') {
        return json({ error: 'target_stable_version_already_published' }, 409);
    }

    const now = Date.now();
    const approvalDigest = await computeApprovalDigest({
        id: targetReleaseId,
        channel: 'stable',
        versionCode: betaRow.version_code,
        sha256: betaRow.sha256,
        minSupportedVersionCode: minSupported,
        forceUpdate,
        releaseNotes,
    });

    const jobId = `prom-${betaRow.version_code}-${crypto.randomUUID().slice(0, 12)}`;
    const cnbTag = `v${betaRow.version_name}`;
    const initialSteps = {
        queued: { status: 'done', at: now, message: '管理员已通过二次鉴权确认转正' },
        verifying_apk: { status: 'pending', at: 0, message: '' },
        uploading_cnb: { status: 'pending', at: 0, message: '' },
        uploading_github: { status: 'pending', at: 0, message: '' },
        verifying_nodes: { status: 'pending', at: 0, message: '' },
        publishing_policy: { status: 'pending', at: 0, message: '' },
        syncing_static: { status: 'pending', at: 0, message: '' },
    };

    // 锁定并保护 R2 对象不被清理
    await env.DB.batch([
        env.DB.prepare('UPDATE beta_apk_objects SET protected_for_promote=1 WHERE release_id=?').bind(sourceReleaseId),
        env.DB.prepare(
            `INSERT INTO promote_jobs(
                id, source_release_id, target_release_id, target_channel, version_name, version_code,
                apk_sha256, apk_size_bytes, git_commit, release_notes, force_update, min_supported_version_code,
                sync_testing, approved_digest, authorized_by_admin, authorized_at, status, current_step,
                steps_json, cnb_tag, idempotency_key, created_at, updated_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).bind(
            jobId,
            sourceReleaseId,
            targetReleaseId,
            'stable',
            betaRow.version_name,
            betaRow.version_code,
            betaRow.sha256,
            betaRow.apk_size_bytes,
            betaRow.git_commit || '',
            releaseNotes,
            forceUpdate ? 1 : 0,
            minSupported,
            syncTesting ? 1 : 0,
            approvalDigest,
            1,
            now,
            'queued',
            'queued',
            JSON.stringify(initialSteps),
            cnbTag,
            idempotencyKey,
            now,
            now,
        ),
    ]);

    const dispatch = await dispatchGitHubPromoteWorkflow(env, { jobId, mode: 'promote' });
    if (!dispatch.ok) {
        const failSteps = {
            ...initialSteps,
            verifying_apk: { status: 'failed', at: Date.now(), message: `GitHub Actions 调度失败 (HTTP ${dispatch.status})` },
        };
        await env.DB.prepare(
            `UPDATE promote_jobs SET status='failed', error_code='github_dispatch_failed', error_message=?, steps_json=?, updated_at=?, completed_at=? WHERE id=?`,
        ).bind(`调度云端发布任务失败 (HTTP ${dispatch.status})`, JSON.stringify(failSteps), Date.now(), Date.now(), jobId).run();
        await releaseR2ProtectIfIdle(env, sourceReleaseId);
        await appendAuditLog(env, {
            actorRole: role,
            action: 'promote_beta_to_stable',
            channel: 'stable',
            releaseId: targetReleaseId,
            versionName: betaRow.version_name,
            versionCode: betaRow.version_code,
            apkSha256: betaRow.sha256,
            result: 'failed',
            detail: { jobId, sourceReleaseId, error: 'github_dispatch_failed', httpStatus: dispatch.status },
        });
        return json({ error: 'github_dispatch_failed', detail: dispatch.detail, jobId }, 502);
    }

    await appendAuditLog(env, {
        actorRole: role,
        action: 'promote_job_started',
        channel: 'stable',
        releaseId: targetReleaseId,
        versionName: betaRow.version_name,
        versionCode: betaRow.version_code,
        apkSha256: betaRow.sha256,
        result: 'ok',
        detail: { jobId, sourceReleaseId, forceUpdate, minSupportedVersionCode: minSupported, syncTesting, approvalDigest },
    });

    const created = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    return json({ ok: true, job: formatPromoteJob(created) }, 202);
}

export async function retryPromoteStaticSync(req, env, jobId, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const readiness = getCloudPromoteReadiness(env);
    if (!readiness.ready) {
        return json({ error: 'cloud_promote_not_configured', missing: readiness.missing }, 503);
    }
    const job = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!job) return json({ error: 'promote_job_not_found' }, 404);
    if (job.status !== 'sync_failed') {
        return json({ error: 'promote_job_not_sync_failed' }, 409);
    }

    const now = Date.now();
    const steps = parseJsonSafe(job.steps_json, {});
    steps.syncing_static = { status: 'running', at: now, message: '正在重试同步静态镜像节点' };
    await env.DB.prepare(
        `UPDATE promote_jobs SET status='syncing_static', current_step='syncing_static', error_code='', error_message='', steps_json=?, updated_at=? WHERE id=?`,
    ).bind(JSON.stringify(steps), now, jobId).run();

    const dispatch = await dispatchGitHubPromoteWorkflow(env, { jobId, mode: 'sync_only' });
    if (!dispatch.ok) {
        steps.syncing_static = { status: 'failed', at: Date.now(), message: `调度重试失败 (HTTP ${dispatch.status})` };
        await env.DB.prepare(
            `UPDATE promote_jobs SET status='sync_failed', error_code='github_dispatch_failed', error_message=?, steps_json=?, updated_at=? WHERE id=?`,
        ).bind(`重试同步调度失败 (HTTP ${dispatch.status})`, JSON.stringify(steps), Date.now(), jobId).run();
        return json({ error: 'github_dispatch_failed', detail: dispatch.detail }, 502);
    }

    await appendAuditLog(env, {
        actorRole: role,
        action: 'promote_retry_static_sync',
        channel: 'stable',
        releaseId: job.target_release_id,
        versionName: job.version_name,
        versionCode: job.version_code,
        apkSha256: job.apk_sha256,
        policyRevision: job.policy_revision,
        result: 'ok',
        detail: { jobId },
    });

    const updated = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    return json({ ok: true, job: formatPromoteJob(updated) }, 202);
}

// ======================= Cloud Runner Endpoints =======================

export async function runnerClaimPromoteJob(req, env, jobId, reqUrl) {
    const auth = await authenticateRunner(req, env);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    const job = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!job) return json({ error: 'promote_job_not_found' }, 404);
    if (!ACTIVE_PROMOTE_STATUSES.includes(job.status)) {
        return json({ error: 'promote_job_not_active', status: job.status }, 409);
    }

    const body = await limitedJson(req, 4096).catch(() => ({}));
    const now = Date.now();
    const mode = String(body.mode || (job.status === 'syncing_static' && job.policy_revision > 0 ? 'sync_only' : 'promote'));

    const steps = parseJsonSafe(job.steps_json, {});
    let nextStatus = job.status;
    if (mode === 'promote' && job.status === 'queued') {
        nextStatus = 'verifying_apk';
        steps.verifying_apk = { status: 'running', at: now, message: '云端执行器已认领任务，正在拉取并校验源 APK' };
    }
    const runUrl = typeof body.runnerRunUrl === 'string' && body.runnerRunUrl.startsWith('https://')
        ? body.runnerRunUrl.slice(0, 512)
        : job.runner_run_url;

    await env.DB.prepare(
        `UPDATE promote_jobs SET status=?, current_step=?, steps_json=?, runner_run_url=?, updated_at=? WHERE id=?`,
    ).bind(nextStatus, nextStatus, JSON.stringify(steps), runUrl, now, jobId).run();

    let apkDownloadUrl = '';
    if (mode === 'promote') {
        const ticket = await signed(
            {
                kind: 'promote_apk',
                jobId,
                releaseId: job.source_release_id,
                sha256: job.apk_sha256,
                exp: now + RUNNER_TICKET_TTL_MS,
            },
            env.FEEDBACK_ADMIN_TOKEN,
        );
        apkDownloadUrl = `${reqUrl.origin}/api/promote/runner/jobs/${encodeURIComponent(jobId)}/apk?ticket=${encodeURIComponent(ticket)}`;
    }

    let stableManifest = null;
    let testingManifest = null;
    if (mode === 'sync_only' || job.policy_revision > 0) {
        const sRow = await env.DB.prepare("SELECT signed_manifest_json FROM update_policies WHERE channel='stable'").first();
        stableManifest = parseJsonSafe(sRow?.signed_manifest_json, null);
        if (job.sync_testing) {
            const tRow = await env.DB.prepare("SELECT signed_manifest_json FROM update_policies WHERE channel='testing'").first();
            testingManifest = parseJsonSafe(tRow?.signed_manifest_json, null);
        }
    }

    return json({
        ok: true,
        mode,
        job: formatPromoteJob(await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first()),
        expectedCertSha256: EXPECTED_APK_CERT_SHA256,
        expectedAppId: TINGYU_APP_ID,
        apkDownloadUrl,
        stableManifest,
        testingManifest,
    });
}

export async function runnerDownloadPromoteApk(req, env, jobId, url) {
    const ticket = url.searchParams.get('ticket') || '';
    const claims = await verified(ticket, env.FEEDBACK_ADMIN_TOKEN);
    if (!claims || claims.kind !== 'promote_apk' || claims.jobId !== jobId || !claims.releaseId) {
        return json({ error: 'promote_apk_ticket_invalid_or_expired' }, 401);
    }

    const job = await env.DB.prepare('SELECT status, source_release_id, apk_sha256 FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!job || !ACTIVE_PROMOTE_STATUSES.includes(job.status) || job.source_release_id !== claims.releaseId) {
        return json({ error: 'promote_job_inactive' }, 409);
    }

    const apkObj = await env.DB.prepare('SELECT * FROM beta_apk_objects WHERE release_id=?').bind(claims.releaseId).first();
    if (!apkObj || apkObj.sha256 !== job.apk_sha256) {
        return json({ error: 'beta_apk_not_found' }, 404);
    }

    const obj = await env.LOGS_BUCKET.get(apkObj.r2_key);
    if (!obj) return json({ error: 'beta_apk_object_missing' }, 404);

    const body = obj.body ?? (await obj.arrayBuffer());
    return new Response(body, {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.android.package-archive',
            'Content-Length': String(apkObj.size_bytes),
            'X-Apk-Sha256': apkObj.sha256,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
        },
    });
}

export async function runnerUpdatePromoteProgress(req, env, jobId) {
    const auth = await authenticateRunner(req, env);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    const job = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!job) return json({ error: 'promote_job_not_found' }, 404);
    if (!ACTIVE_PROMOTE_STATUSES.includes(job.status)) {
        return json({ error: 'promote_job_not_active' }, 409);
    }

    const body = await limitedJson(req, 8192);
    const step = String(body.step || '').trim();
    if (!ACTIVE_PROMOTE_STATUSES.includes(step)) {
        return json({ error: 'invalid_promote_step' }, 400);
    }

    const now = Date.now();
    const steps = parseJsonSafe(job.steps_json, {});
    const order = ['queued', 'verifying_apk', 'uploading_cnb', 'uploading_github', 'verifying_nodes', 'publishing_policy', 'syncing_static'];
    const targetIdx = order.indexOf(step);
    for (let i = 0; i < targetIdx; i++) {
        const k = order[i];
        if (!steps[k] || steps[k].status !== 'done') {
            steps[k] = { status: 'done', at: steps[k]?.at || now, message: steps[k]?.message || '已完成' };
        }
    }
    steps[step] = {
        status: 'running',
        at: now,
        message: scrubText(String(body.message || '')).slice(0, 240),
    };

    await env.DB.prepare(
        `UPDATE promote_jobs SET status=?, current_step=?, steps_json=?, updated_at=? WHERE id=?`,
    ).bind(step, step, JSON.stringify(steps), now, jobId).run();

    return json({ ok: true, status: step });
}

export async function runnerFinalizePromote(req, env, jobId) {
    const auth = await authenticateRunner(req, env);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    const signing = getSigningCredentials(env);
    if (!signing) return json({ error: 'publish_signing_not_configured' }, 503);

    const job = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!job) return json({ error: 'promote_job_not_found' }, 404);
    if (!job.authorized_by_admin) return json({ error: 'admin_authorization_required' }, 403);
    if (!ACTIVE_PROMOTE_STATUSES.includes(job.status)) {
        return json({ error: 'promote_job_not_active' }, 409);
    }

    const body = await limitedJson(req, 32768);
    const cnbTag = String(body.cnbTag || job.cnb_tag || `v${job.version_name}`).slice(0, 96);
    const cnbReleaseId = String(body.cnbReleaseId || '').slice(0, 64);

    const rawUrls = Array.isArray(body.downloadUrls) ? body.downloadUrls : [];
    const downloadUrls = rawUrls
        .filter(u => u && typeof u.id === 'string' && typeof u.label === 'string' && typeof u.url === 'string' && u.url.startsWith('https://'))
        .map((u, idx) => ({
            id: u.id.slice(0, 32),
            label: u.label.slice(0, 64),
            url: u.url.slice(0, 512),
            priority: Number.isInteger(u.priority) ? u.priority : idx + 1,
        }));

    if (downloadUrls.some(u => u.url.includes('/api/beta/download'))) {
        return json({ error: 'stable_cannot_use_private_beta_urls' }, 403);
    }
    const cnbNode = downloadUrls.find(u => u.id === 'cnb-primary');
    const ghNode = downloadUrls.find(u => u.id === 'github-backup');
    if (!cnbNode || !ghNode) {
        return json({ error: 'both_cnb_and_github_nodes_required' }, 400);
    }

    const nodeVerifications = body.nodeVerifications && typeof body.nodeVerifications === 'object' ? body.nodeVerifications : {};
    for (const nodeId of ['cnb-primary', 'github-backup']) {
        const v = nodeVerifications[nodeId];
        if (!v || !v.accessible || String(v.sha256 || '').toLowerCase() !== job.apk_sha256
            || Number(v.sizeBytes) !== job.apk_size_bytes
            || String(v.certSha256 || '').toLowerCase() !== EXPECTED_APK_CERT_SHA256) {
            return json({ error: `node_full_verification_failed:${nodeId}` }, 400);
        }
    }

    // 边缘节点再次实时探活，确保非 HTML 直链且大小一致
    const edgeProbes = {};
    for (const mirror of downloadUrls) {
        const probe = await probeApkDownloadUrl(mirror.url, job.apk_size_bytes);
        edgeProbes[mirror.id] = probe;
        if (!probe.accessible) {
            return json({ error: `edge_probe_failed:${mirror.id}:${probe.detail}` }, 502);
        }
    }

    // 二次校验正式版单调递增要求
    const currentStable = await env.DB.prepare(
        "SELECT version_code FROM releases WHERE channel='stable' AND status='published' ORDER BY version_code DESC, published_at DESC LIMIT 1",
    ).first();
    if (currentStable && job.version_code <= currentStable.version_code) {
        return json({ error: 'version_code_not_monotonic' }, 409);
    }

    const betaRow = await env.DB.prepare('SELECT * FROM releases WHERE id=?').bind(job.source_release_id).first();
    if (!betaRow || betaRow.sha256 !== job.apk_sha256) {
        return json({ error: 'source_beta_mismatch' }, 409);
    }

    const currentStablePolicy = await env.DB.prepare(
        "SELECT policy_revision FROM update_policies WHERE channel='stable'",
    ).first();
    const stableRevision = (currentStablePolicy?.policy_revision ?? 0) + 1;

    const now = Date.now();
    const expiresAtMs = now + 30 * 86400_000;
    const abis = parseJsonSafe(betaRow.abis_json, ['arm64-v8a', 'armeabi-v7a']);
    const preparedTarget = await env.DB.prepare('SELECT rich_notes_json FROM releases WHERE id=?').bind(job.target_release_id).first();
    const richNotes = parseJsonSafe(preparedTarget?.rich_notes_json, null);
    if (richNotes && (!validateRichTextDoc(richNotes).ok || richTextToPlainText(richNotes).trim() !== job.release_notes.trim())) {
        return json({ error: 'promote_rich_notes_mismatch' }, 409);
    }

    const unsignedStableManifest = {
        schemaVersion: 1,
        appId: TINGYU_APP_ID,
        channel: 'stable',
        policyRevision: stableRevision,
        policyAction: 'normal',
        updateEnabled: true,
        latestVersionName: job.version_name,
        latestVersionCode: job.version_code,
        minSupportedVersionCode: job.min_supported_version_code,
        releaseId: job.target_release_id,
        gitCommit: job.git_commit,
        releaseNotes: job.release_notes,
        ...(richNotes ? { richNotes } : {}),
        publishedAt: new Date(now).toISOString(),
        publishedAtEpochMs: now,
        policyExpiresAt: new Date(expiresAtMs).toISOString(),
        policyExpiresAtEpochMs: expiresAtMs,
        offlineGraceHours: DEFAULT_OFFLINE_GRACE_HOURS,
        apkSizeBytes: job.apk_size_bytes,
        sha256: job.apk_sha256,
        apkCertSha256: EXPECTED_APK_CERT_SHA256,
        minSdk: betaRow.min_sdk || 24,
        supportedAbis: abis,
        downloadUrls,
    };

    const signedStableManifest = await signUpdateManifest(
        unsignedStableManifest,
        signing.privateKeyJwk,
        signing.keyId,
    );
    const stableNodeSync = {
        cloudflareLivePolicy: { status: 'synced', at: now, policyRevision: stableRevision },
        cnbStaticJson: { status: 'syncing', at: now },
    };

    const steps = parseJsonSafe(job.steps_json, {});
    steps.verifying_nodes = { status: 'done', at: now, message: 'CNB 与 GitHub 双节点完整回验通过' };
    steps.publishing_policy = { status: 'done', at: now, message: `已签发正式策略 #${stableRevision}` };
    steps.syncing_static = { status: 'running', at: now, message: '正在同步 CNB 静态策略文件' };

    const stmts = [
        env.DB.prepare(
            `INSERT INTO releases(
                id, channel, status, version_name, version_code, min_supported_version_code,
                force_update, apk_size_bytes, sha256, apk_cert_sha256, min_sdk, abis_json,
                git_commit, release_notes, download_urls_json, cnb_tag, cnb_release_id,
                fixed_issues_json, verification_json, approved_digest, approved_at, published_at,
                created_at, updated_at, source_beta_release_id
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET
                status='published', min_supported_version_code=excluded.min_supported_version_code,
                force_update=excluded.force_update, release_notes=excluded.release_notes,
                download_urls_json=excluded.download_urls_json, cnb_tag=excluded.cnb_tag,
                cnb_release_id=excluded.cnb_release_id, verification_json=excluded.verification_json,
                approved_digest=excluded.approved_digest, approved_at=excluded.approved_at,
                published_at=excluded.published_at, updated_at=excluded.updated_at,
                source_beta_release_id=excluded.source_beta_release_id`,
        ).bind(
            job.target_release_id,
            'stable',
            'published',
            job.version_name,
            job.version_code,
            job.min_supported_version_code,
            job.force_update,
            job.apk_size_bytes,
            job.apk_sha256,
            EXPECTED_APK_CERT_SHA256,
            betaRow.min_sdk || 24,
            JSON.stringify(abis),
            job.git_commit,
            job.release_notes,
            JSON.stringify(downloadUrls),
            cnbTag,
            cnbReleaseId,
            betaRow.fixed_issues_json || '[]',
            JSON.stringify({ promotedFrom: job.source_release_id, nodes: nodeVerifications, edgeProbes }),
            job.approved_digest,
            job.authorized_at,
            now,
            now,
            now,
            job.source_release_id,
        ),
        env.DB.prepare(
            `INSERT OR REPLACE INTO update_policies(
                channel, policy_revision, policy_action, update_enabled,
                latest_version_name, latest_version_code, min_supported_version_code,
                release_id, signed_manifest_json, node_sync_json, updated_at
            ) VALUES('stable',?,?,1,?,?,?,?,?,?,?)`,
        ).bind(
            stableRevision,
            'normal',
            job.version_name,
            job.version_code,
            signedStableManifest.minSupportedVersionCode,
            job.target_release_id,
            JSON.stringify(signedStableManifest, null, 2),
            JSON.stringify(stableNodeSync),
            now,
        ),
        env.DB.prepare(
            "UPDATE feedback_links SET workflow_stage='published', fixed_version=?, updated_at=? WHERE target_version=? AND workflow_stage IN ('tested_ok','pending_test','fixing','confirmed')",
        ).bind(job.version_name, now, job.version_name),
        env.DB.prepare(
            "UPDATE issue_notes SET workflow_stage='published', fixed_version=?, updated_at=? WHERE target_version=? AND workflow_stage IN ('tested_ok','pending_test','fixing','confirmed')",
        ).bind(job.version_name, now, job.version_name),
        env.DB.prepare('UPDATE beta_apk_objects SET protected_for_promote=0 WHERE release_id=?').bind(job.source_release_id),
        env.DB.prepare(
            `UPDATE promote_jobs SET
                status='syncing_static', current_step='syncing_static', steps_json=?,
                cnb_tag=?, cnb_release_id=?, download_urls_json=?, policy_revision=?, updated_at=?
             WHERE id=?`,
        ).bind(
            JSON.stringify(steps),
            cnbTag,
            cnbReleaseId,
            JSON.stringify(downloadUrls),
            stableRevision,
            now,
            jobId,
        ),
    ];

    for (const mirror of downloadUrls) {
        const ep = edgeProbes[mirror.id];
        stmts.push(
            env.DB.prepare(
                `INSERT OR REPLACE INTO download_nodes(
                    id, release_id, node_type, label, url, accessible, http_status,
                    verified_size_bytes, verified_sha256, integrity_ok, latency_ms, last_checked_at, detail
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            ).bind(
                `${job.target_release_id}:${mirror.id}`,
                job.target_release_id,
                mirror.id,
                mirror.label,
                mirror.url,
                1,
                ep?.httpStatus || 200,
                job.apk_size_bytes,
                job.apk_sha256,
                1,
                ep?.latencyMs || 0,
                now,
                'full_download_sha256_verified',
            ),
        );
    }

    await env.DB.batch(stmts);

    // 仅在 stable 正式发布成功后，若管理员勾选同步旧版迁移通道，才同步相同的已正式发布 APK
    let signedTestingManifest = null;
    if (job.sync_testing) {
        const curTestingPolicy = await env.DB.prepare("SELECT policy_revision FROM update_policies WHERE channel='testing'").first();
        const testingRevision = (curTestingPolicy?.policy_revision ?? 0) + 1;
        const testingReleaseId = `rel-testing-${job.version_name}-${job.version_code}`;
        signedTestingManifest = await signUpdateManifest(
            {
                ...unsignedStableManifest,
                channel: 'testing',
                policyRevision: testingRevision,
                releaseId: testingReleaseId,
            },
            signing.privateKeyJwk,
            signing.keyId,
        );
        await env.DB.batch([
            env.DB.prepare(
                `INSERT OR REPLACE INTO releases(
                    id, channel, status, version_name, version_code, min_supported_version_code,
                    force_update, apk_size_bytes, sha256, apk_cert_sha256, min_sdk, abis_json,
                    git_commit, release_notes, download_urls_json, cnb_tag, cnb_release_id,
                    fixed_issues_json, verification_json, approved_digest, approved_at, published_at,
                    created_at, updated_at, source_beta_release_id
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            ).bind(
                testingReleaseId,
                'testing',
                'published',
                job.version_name,
                job.version_code,
                job.min_supported_version_code,
                job.force_update,
                job.apk_size_bytes,
                job.apk_sha256,
                EXPECTED_APK_CERT_SHA256,
                betaRow.min_sdk || 24,
                JSON.stringify(abis),
                job.git_commit,
                job.release_notes,
                JSON.stringify(downloadUrls),
                cnbTag,
                cnbReleaseId,
                '[]',
                JSON.stringify({ migratedFromStable: job.target_release_id }),
                job.approved_digest,
                job.authorized_at,
                now,
                now,
                now,
                job.source_release_id,
            ),
            env.DB.prepare(
                `INSERT OR REPLACE INTO update_policies(
                    channel, policy_revision, policy_action, update_enabled,
                    latest_version_name, latest_version_code, min_supported_version_code,
                    release_id, signed_manifest_json, node_sync_json, updated_at
                ) VALUES('testing',?,?,1,?,?,?,?,?,?,?)`,
            ).bind(
                testingRevision,
                'normal',
                job.version_name,
                job.version_code,
                signedTestingManifest.minSupportedVersionCode,
                testingReleaseId,
                JSON.stringify(signedTestingManifest, null, 2),
                JSON.stringify({ cloudflareLivePolicy: { status: 'synced', at: now, policyRevision: testingRevision }, cnbStaticJson: { status: 'syncing', at: now } }),
                now,
            ),
        ]);
    }

    await appendAuditLog(env, {
        actorRole: 'admin',
        action: 'promote_beta_to_stable',
        channel: 'stable',
        releaseId: job.target_release_id,
        versionName: job.version_name,
        versionCode: job.version_code,
        apkSha256: job.apk_sha256,
        policyRevision: stableRevision,
        result: 'ok',
        detail: {
            jobId,
            sourceBetaReleaseId: job.source_release_id,
            syncTesting: Boolean(job.sync_testing),
            downloadUrls: downloadUrls.map(u => ({ id: u.id, url: u.url })),
        },
    });

    return json({
        ok: true,
        policyRevision: stableRevision,
        stableManifest: signedStableManifest,
        testingManifest: signedTestingManifest,
    });
}

export async function runnerReportSyncResult(req, env, jobId) {
    const auth = await authenticateRunner(req, env);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    const job = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!job) return json({ error: 'promote_job_not_found' }, 404);

    const body = await limitedJson(req, 4096);
    const cnbSynced = Boolean(body.cnbSynced);
    const cnbUrl = String(body.cnbUrl || 'https://cnb.cool/tingyu-2026/releases/-/git/raw/main/stable.json').slice(0, 512);
    const now = Date.now();
    const steps = parseJsonSafe(job.steps_json, {});

    const stablePolicy = await env.DB.prepare("SELECT * FROM update_policies WHERE channel='stable'").first();
    if (stablePolicy) {
        const sync = parseJsonSafe(stablePolicy.node_sync_json, {});
        sync.cnbStaticJson = cnbSynced
            ? { status: 'synced', at: now, policyRevision: stablePolicy.policy_revision, url: cnbUrl }
            : { status: 'failed', at: now, policyRevision: stablePolicy.policy_revision, error: scrubText(String(body.errorMessage || 'cnb_static_sync_failed')).slice(0, 240) };
        await env.DB.prepare('UPDATE update_policies SET node_sync_json=?, updated_at=? WHERE channel=?')
            .bind(JSON.stringify(sync), now, 'stable').run();
    }
    if (job.sync_testing) {
        const testingPolicy = await env.DB.prepare("SELECT * FROM update_policies WHERE channel='testing'").first();
        if (testingPolicy) {
            const syncT = parseJsonSafe(testingPolicy.node_sync_json, {});
            syncT.cnbStaticJson = cnbSynced
                ? { status: 'synced', at: now, policyRevision: testingPolicy.policy_revision, url: 'https://cnb.cool/tingyu-2026/releases/-/git/raw/main/testing.json' }
                : { status: 'failed', at: now, policyRevision: testingPolicy.policy_revision, error: scrubText(String(body.errorMessage || 'cnb_static_sync_failed')).slice(0, 240) };
            await env.DB.prepare('UPDATE update_policies SET node_sync_json=?, updated_at=? WHERE channel=?')
                .bind(JSON.stringify(syncT), now, 'testing').run();
        }
    }

    if (cnbSynced) {
        steps.syncing_static = { status: 'done', at: now, message: 'CNB 静态更新策略已同步并回验' };
        await env.DB.prepare(
            `UPDATE promote_jobs SET status='succeeded', current_step='succeeded', steps_json=?, error_code='', error_message='', updated_at=?, completed_at=? WHERE id=?`,
        ).bind(JSON.stringify(steps), now, now, jobId).run();
    } else {
        const errMsg = scrubText(String(body.errorMessage || 'CNB 静态策略同步失败（线上策略已生效）')).slice(0, 240);
        steps.syncing_static = { status: 'failed', at: now, message: errMsg };
        await env.DB.prepare(
            `UPDATE promote_jobs SET status='sync_failed', current_step='sync_failed', steps_json=?, error_code='static_sync_failed', error_message=?, updated_at=? WHERE id=?`,
        ).bind(JSON.stringify(steps), errMsg, now, jobId).run();
    }

    await appendAuditLog(env, {
        actorRole: 'admin',
        action: 'sync_static_nodes',
        channel: 'stable',
        releaseId: job.target_release_id,
        versionName: job.version_name,
        versionCode: job.version_code,
        apkSha256: job.apk_sha256,
        policyRevision: job.policy_revision,
        result: cnbSynced ? 'ok' : 'failed',
        detail: { jobId, cnbSynced, cnbUrl },
    });

    return json({ ok: true, status: cnbSynced ? 'succeeded' : 'sync_failed' });
}

export async function runnerFailPromoteJob(req, env, jobId) {
    const auth = await authenticateRunner(req, env);
    if (!auth.ok) return json({ error: auth.error }, auth.status);

    const job = await env.DB.prepare('SELECT * FROM promote_jobs WHERE id=?').bind(jobId).first();
    if (!job) return json({ error: 'promote_job_not_found' }, 404);

    const body = await limitedJson(req, 4096).catch(() => ({}));
    const now = Date.now();
    const errorCode = scrubText(String(body.errorCode || 'runner_failed')).slice(0, 64);
    const errorMessage = scrubText(String(body.errorMessage || '云端转正任务执行失败')).slice(0, 240);
    const step = String(body.step || job.current_step || 'verifying_apk');
    const steps = parseJsonSafe(job.steps_json, {});
    steps[step] = { status: 'failed', at: now, message: errorMessage };

    // 若正式策略已经签发（policy_revision > 0），绝不标记为未生效失败，而是标记为 sync_failed 以便安全重试静态同步
    const nextStatus = job.policy_revision > 0 ? 'sync_failed' : 'failed';
    await env.DB.prepare(
        `UPDATE promote_jobs SET status=?, current_step=?, steps_json=?, error_code=?, error_message=?, updated_at=?, completed_at=? WHERE id=?`,
    ).bind(nextStatus, nextStatus, JSON.stringify(steps), errorCode, errorMessage, now, nextStatus === 'failed' ? now : 0, jobId).run();

    if (nextStatus === 'failed') {
        await releaseR2ProtectIfIdle(env, job.source_release_id);
    }

    await appendAuditLog(env, {
        actorRole: 'admin',
        action: 'promote_beta_to_stable',
        channel: 'stable',
        releaseId: job.target_release_id,
        versionName: job.version_name,
        versionCode: job.version_code,
        apkSha256: job.apk_sha256,
        policyRevision: job.policy_revision,
        result: 'failed',
        detail: { jobId, step, errorCode, errorMessage, policyAlreadyLive: job.policy_revision > 0 },
    });

    return json({ ok: true, status: nextStatus });
}
