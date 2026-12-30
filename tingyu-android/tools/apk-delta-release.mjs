import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export const DELTA_MIN_BASE_CODE = 623; // first release with the decoder
export const DELTA_MAX_PATCH = 32*1024*1024;
const PIN = 'v5.1.3';
const ZIP_SHA = '77f141386e5d8f785c1c846e10fbbc19b6c05aa00e3f59cc44670fb3f0e2ae94';
const PINS = {
    'hdiffz.exe':'f5ed7ac622a2daf4a31cc21ffa8ea1717f92323e79ef5ae695c5c9238a282f52',
    'hpatchz.exe':'9703c694b5955c576d9f0e26e98b60941f0bbb53b382b1f1988d75d461e580cb',
};
export const shaFile = file => createHash('sha256').update(readFileSync(file)).digest('hex');
export const patchAssetName = (baseCode,targetCode,sha) => `tingyu-${baseCode}-to-${targetCode}-${sha.slice(0,12)}.hdiff`;
const CERT = 'a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d';

export function eligibleReleaseBases(rows,draft) {
    if (!['stable','private_beta'].includes(draft.channel) || draft.apkCertSha256 !== CERT ||
        draft.versionCode <= DELTA_MIN_BASE_CODE) return [];
    return (rows || []).filter(r => r.channel===draft.channel && r.status==='published' &&
        Number.isSafeInteger(r.version_code) && r.version_code>=DELTA_MIN_BASE_CODE &&
        r.version_code<draft.versionCode && r.apk_cert_sha256===CERT && /^[a-f0-9]{64}$/.test(r.sha256) &&
        r.sha256!==draft.sha256 && /^[A-Za-z0-9._-]{1,96}$/.test(r.id) &&
        /^[A-Za-z0-9._-]{1,64}$/.test(r.version_name))
        .sort((a,b)=>b.version_code-a.version_code).slice(0,3);
}

export function findBaseApk(row,targetPath,archiveRoot='') {
    const name=`tingyu-${row.version_name}-release.apk`;
    const dirs=[path.dirname(targetPath),path.dirname(path.dirname(targetPath)),archiveRoot].filter(Boolean);
    for (const dir of [...new Set(dirs)]) {
        for (const file of [path.join(dir,name),path.join(dir,row.version_name,name)]) {
            try {
                if (statSync(file).isFile() && statSync(file).size===Number(row.apk_size_bytes) && shaFile(file)===row.sha256)
                    return file;
            } catch { /* Missing/modified archive -> full package. */ }
        }
    }
    return null;
}

/** Official Windows x64 build, verified against both release archive and extracted executable digests. */
export async function pinnedDeltaTool(workDir) {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('delta_tool_platform_unsupported');
    const cache=path.join(workDir,'hdiffpatch-'+PIN);
    const bin=path.join(cache,'windows64');
    const valid=()=>Object.entries(PINS).every(([name,sha])=>existsSync(path.join(bin,name)) && shaFile(path.join(bin,name))===sha);
    if (!valid()) {
        mkdirSync(cache,{recursive:true});
        const file=path.join(cache,'hdiffpatch.zip');
        const res=await fetch(`https://github.com/sisong/HDiffPatch/releases/download/${PIN}/hdiffpatch_${PIN}_bin_windows64.zip`,
            {signal:AbortSignal.timeout(60000)});
        if (!res.ok || Number(res.headers.get('content-length'))>2*1024*1024) throw Error('delta_tool_download_failed');
        const bytes=Buffer.from(await res.arrayBuffer());
        if (bytes.length>2*1024*1024 || createHash('sha256').update(bytes).digest('hex')!==ZIP_SHA)
            throw Error('delta_tool_archive_hash_mismatch');
        writeFileSync(file,bytes);
        const unpack=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
            'Expand-Archive -LiteralPath $env:TINGYU_HDIFF_ZIP -DestinationPath $env:TINGYU_HDIFF_DEST -Force'],
        {env:{...process.env,TINGYU_HDIFF_ZIP:file,TINGYU_HDIFF_DEST:cache},encoding:'utf8',timeout:60000,windowsHide:true});
        if(unpack.status!==0 || !valid()) throw Error('delta_tool_executable_hash_mismatch');
    }
    return {diff:path.join(bin,'hdiffz.exe'),patch:path.join(bin,'hpatchz.exe')};
}

export function createVerifiedDelta({tools,oldApk,newApk,base,draft,outDir}) {
    if (shaFile(oldApk)!==base.sha256 || shaFile(newApk)!==draft.sha256 ||
        statSync(newApk).size!==draft.apkSizeBytes) throw Error('delta_input_changed');
    const root=path.resolve(outDir);
    mkdirSync(root,{recursive:true});
    const work=mkdtempSync(path.join(root,'candidate-'));
    const relative=path.relative(root,path.resolve(work));
    if (!/^candidate-[A-Za-z0-9]+$/.test(relative) || path.isAbsolute(relative)) throw Error('delta_temp_path_invalid');
    const patchFile=path.join(work,'transport.hdiff');
    const rebuilt=path.join(work,'rebuilt.apk');
    try {
        const start=Date.now();
        const diff=spawnSync(tools.diff,['-s-64','-SD-256k','-c-zlib-6','-p-2',oldApk,newApk,patchFile],
            {timeout:120000,windowsHide:true,stdio:'ignore'});
        if(diff.status!==0) throw Error('delta_generation_failed');
        const generatedMs=Date.now()-start;
        const patchSize=statSync(patchFile).size;
        if (patchSize>DELTA_MAX_PATCH || patchSize*10>draft.apkSizeBytes*7) return null;
        const patchStart=Date.now();
        const apply=spawnSync(tools.patch,['-s-4m',oldApk,patchFile,rebuilt],
            {timeout:120000,windowsHide:true,stdio:'ignore'});
        if (apply.status!==0 || statSync(rebuilt).size!==draft.apkSizeBytes || shaFile(rebuilt)!==draft.sha256)
            throw Error('delta_roundtrip_mismatch');
        const patchSha256=shaFile(patchFile);
        const dist=path.join(outDir,patchAssetName(base.version_code,draft.versionCode,patchSha256));
        writeFileSync(dist,readFileSync(patchFile));
        return {path:dist,baseReleaseId:base.id,baseVersionCode:base.version_code,
            baseSha256:base.sha256,patchSha256,patchSizeBytes:patchSize,generatedMs,appliedMs:Date.now()-patchStart};
    } finally {
        if (path.resolve(work) === path.join(root,relative)) rmSync(work,{recursive:true,force:true});
    }
}

export function encryptVaultTransportBytes(plaintext,expectedSha,expectedSize) {
    if (plaintext.length!==expectedSize || createHash('sha256').update(plaintext).digest('hex')!==expectedSha)
        throw Error('delta_vault_source_mismatch');
    const key=randomBytes(32),iv=randomBytes(16);
    const cipher=createCipheriv('aes-256-ctr',key,iv);
    const encrypted=Buffer.concat([cipher.update(plaintext),cipher.final()]);
    return {encrypted,assetKeyB64:key.toString('base64'),ivB64:iv.toString('base64'),
        ciphertextSha256:createHash('sha256').update(encrypted).digest('hex')};
}
