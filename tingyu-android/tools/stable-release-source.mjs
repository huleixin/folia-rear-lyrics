import { createHash } from 'node:crypto';
import { createReadStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { stableSourceLocation, stableSourceMatchesApk, stableSourceIsListed } from '../shared/stableReleaseSource.mjs';
import { verifyPublicAssetRanges } from './verifiedPublicDownload.mjs';

export async function checksumFile(file) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

function run(program, args, cwd, extra = {}) {
    const result = spawnSync(program, args, { cwd, stdio: 'inherit', ...extra });
    if (result.status !== 0) throw new Error(`${program} ${args[0]} 失败`);
    return result.stdout;
}

const sensitiveName = /(?:^|\/)(?:\.git|\.wrangler|\.release-work|node_modules|private|keystore\.properties|local\.properties|google-services\.json)(?:\/|$)|\.(?:dpapi|jks|keystore|p12|pfx|pem|key|sqlite3?|db|apk|pyc)$/i;
const sensitiveContent = [
    /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----(?:\r?\n|\\n)[\s'" +]*[A-Za-z0-9+/=]{24,}/,
    /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}|sk_(?:live|prod)_[A-Za-z0-9]{20,})\b/,
];
const credentialAssignment = /^\s*(?:_authToken|storePassword|keyPassword|publishSecret|ADMIN_TOKEN|API_TOKEN|AWS_SECRET_ACCESS_KEY)\s*[:=]\s*['"]?([A-Za-z0-9_+/=-]{16,})/gim;
const inlineCredential = /:\/\/[^\s:@/]+:[^\s@/]+@([\w.-]+)/g;
const exampleHost = /^(?:(?:[\w-]+\.)*example\.(?:com|net|org)|(?:[\w-]+\.)+(?:example|test|invalid)|host|localhost)$/i;

export function auditStableSourceTree(root) {
    const required = [
        'LICENSE', 'tingyu-android/LICENSE', 'tingyu-android/THIRD-PARTY-NOTICES.md',
        'tingyu-android/package.json', 'tingyu-android/package-lock.json', 'tingyu-android/index.html',
        'tingyu-android/vite.config.ts', 'tingyu-android/capacitor.config.json',
        'tingyu-android/src', 'tingyu-android/public', 'tingyu-android/dev/build',
        'tingyu-android/android/settings.gradle', 'tingyu-android/android/app/build.gradle',
        'tingyu-android/android/gradle/wrapper/gradle-wrapper.jar',
        'tingyu-android/android/app/src/main/AndroidManifest.xml',
        'tingyu-android/android/app/src/main/res', 'tingyu-android/android/app/src/main/cpp',
    ];
    for (const name of required) {
        if (!existsSync(path.join(root, name))) throw new Error(`对应源码缺少 ${name}`);
    }
    function scan(dir) {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const file = path.join(dir, entry.name);
            const name = path.relative(root, file).split(path.sep).join('/');
            if (sensitiveName.test(name) || (/^\.env(?:\.|$)/i.test(entry.name) && entry.name !== '.env.example')) {
                throw new Error(`源码归档含本地文件或敏感路径 ${name}`);
            }
            if (entry.isDirectory()) {
                scan(file);
                continue;
            }
            if (!lstatSync(file).isFile()) throw new Error(`源码归档含非普通文件 ${name}`);
            const data = readFileSync(file, 'utf8');
            const isTestPath = /(?:^|\/)(?:test|tests)(?:\/|$)/.test(name);
            const hasInlineCredential = [...data.matchAll(inlineCredential)].some(match =>
                !isTestPath || !exampleHost.test(match[1]));
            const hasCredentialAssignment = [...data.matchAll(credentialAssignment)].some(match =>
                !isTestPath || !/^test-[a-z0-9-]+$/.test(match[1]));
            if (hasInlineCredential || hasCredentialAssignment || sensitiveContent.some(pattern => pattern.test(data))) {
                throw new Error(`源码归档出现可能的凭据 ${name}，请先核查原文件`);
            }
        }
    }
    scan(root);
}

export async function buildStableFromSource({ projectRoot, workDir, ref, inspectApk }) {
    if (process.platform !== 'win32') throw new Error('当前正式构建脚本使用 Windows Gradle Wrapper');
    if (!ref || typeof ref !== 'string') throw new Error('请通过 --source-ref 指定已审查的构建提交');
    const git = args => run('git', args, projectRoot, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }).trim();
    const commit = git(['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']);
    const repositoryRoot = git(['rev-parse', '--show-toplevel']);
    const pkg = JSON.parse(git(['show', commit + ':tingyu-android/package.json']));
    const { assetName } = stableSourceLocation(pkg.version);
    const signingFile = process.env.TINGYU_RELEASE_KEYSTORE_PROPERTIES;
    if (!signingFile || !path.isAbsolute(signingFile) || !existsSync(signingFile)) {
        throw new Error('请设置 TINGYU_RELEASE_KEYSTORE_PROPERTIES 为归档外的签名配置绝对路径');
    }
    mkdirSync(workDir, { recursive: true });
    const stage = mkdtempSync(path.join(workDir, 'frozen-source-'));
    const archive = path.join(stage, assetName);
    const extracted = path.join(stage, 'src');
    mkdirSync(extracted);
    run('git', ['archive', '--format=zip', '-o', archive, commit, 'LICENSE', 'tingyu-android'], repositoryRoot);
    run('tar.exe', ['-xf', archive, '-C', extracted], repositoryRoot);
    auditStableSourceTree(extracted);
    const archiveSha256 = await checksumFile(archive);
    const cwd = path.join(extracted, 'tingyu-android');
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
        if (/^(?:VITE_|FOLIA_|VERCEL_|ORG_GRADLE_PROJECT_|GIT_(?:DIR|WORK_TREE|COMMON_DIR|INDEX_FILE)$|GRADLE_OPTS$|NODE_OPTIONS$)/i.test(key)) delete env[key];
    }
    env.GIT_CEILING_DIRECTORIES = stage;
    env.TINGYU_BUILD_SOURCE_COMMIT = commit;
    env.VERCEL_GIT_COMMIT_SHA = commit;
    env.VERCEL_GIT_COMMIT_REF = stableSourceLocation(pkg.version).tag;
    run('cmd.exe', ['/d', '/c', 'npm ci'], cwd, { env });
    run('cmd.exe', ['/d', '/c', 'npm run build:android:release'], cwd, { env });
    const built = path.join(cwd, 'android/app/build/outputs/apk/release/app-release.apk');
    const apk = inspectApk(built);
    if (apk.versionName !== pkg.version || apk.versionCode !== pkg.androidVersionCode) {
        throw new Error('构建结果版本与冻结源码的版本不同');
    }
    const apkPath = path.join(stage, `tingyu-${apk.versionName}-release.apk`);
    copyFileSync(built, apkPath);
    const receipt = {
        schemaVersion: 1, commit, versionName: apk.versionName, versionCode: apk.versionCode,
        apkSha256: apk.sha256, archiveSha256, archiveSizeBytes: statSync(archive).size,
    };
    const receiptPath = path.join(stage, 'stable-build.json');
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    return { apkPath, archive, receiptPath, receipt };
}

export async function readStableBuildReceipt(receiptPath, apk) {
    if (!receiptPath || typeof receiptPath !== 'string') {
        throw new Error('正式候选需要 --source-receipt <stable-build.json>，来自同一次冻结源码构建');
    }
    const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
    if (!stableSourceMatchesApk(receipt, apk)) throw new Error('对应源码构建回执与 APK 不匹配');
    const archive = path.resolve(path.dirname(receiptPath), stableSourceLocation(apk.versionName).assetName);
    if (statSync(archive).size !== receipt.archiveSizeBytes || await checksumFile(archive) !== receipt.archiveSha256) {
        throw new Error('源码归档与构建回执不匹配');
    }
    return receipt;
}

export async function checkPublicStableSource(source, apk, fetcher = fetch) {
    if (!stableSourceMatchesApk(source, apk)) throw new Error('缺少与正式 APK 对应的源码回执');
    const { archiveUrl, releaseApi } = stableSourceLocation(apk.versionName);
    const apiResponse = await fetcher(releaseApi, { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
    if (!apiResponse.ok || !stableSourceIsListed(await apiResponse.json(), source)) {
        throw new Error('GitHub Release 尚未公开列出与该 APK 匹配的源码归档和 SHA-256');
    }
    if (process.env.TINGYU_PUBLIC_DOWNLOAD_RANGES === '1' && fetcher === fetch) {
        await verifyPublicAssetRanges(archiveUrl, source.archiveSizeBytes, source.archiveSha256);
        return archiveUrl;
    }
    const response = await fetcher(archiveUrl, { cache: 'no-store', signal: AbortSignal.timeout(180_000) });
    if (!response.ok || !response.body) throw new Error('对应源码归档无法匿名下载');
    const hash = createHash('sha256');
    let size = 0;
    for await (const chunk of response.body) {
        size += chunk.length;
        if (size > source.archiveSizeBytes) throw new Error('对应源码归档体积超出构建回执');
        hash.update(chunk);
    }
    if (size !== source.archiveSizeBytes || hash.digest('hex') !== source.archiveSha256) {
        throw new Error('公网对应源码归档与构建回执不匹配');
    }
    return archiveUrl;
}
