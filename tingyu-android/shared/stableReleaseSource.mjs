const repository = 'huleixin/folia-rear-lyrics';
const sha256 = /^[a-f0-9]{64}$/;

export function stableSourceLocation(versionName) {
    if (!/^\d+\.\d+\.\d+$/.test(versionName)) throw new Error('Expected a stable version number');
    const tag = 'v' + versionName;
    const assetName = `tingyu-${versionName}-corresponding-source.zip`;
    return {
        tag,
        assetName,
        archiveUrl: `https://github.com/${repository}/releases/download/${tag}/${assetName}`,
        releaseApi: `https://api.github.com/repos/${repository}/releases/tags/${tag}`,
    };
}

export function stableSourceMatchesApk(source, apk) {
    return source?.schemaVersion === 1 &&
        /^[a-f0-9]{40}$/.test(source.commit) &&
        /^\d+\.\d+\.\d+$/.test(source.versionName) &&
        sha256.test(source.archiveSha256) &&
        Number.isSafeInteger(source.archiveSizeBytes) && source.archiveSizeBytes > 0 &&
        sha256.test(source.apkSha256) && source.apkSha256 === apk.sha256 &&
        source.versionName === apk.versionName && source.versionCode === apk.versionCode;
}

export function stableSourceIsListed(release, source) {
    const location = stableSourceLocation(source.versionName);
    return release?.tag_name === location.tag && release.draft === false &&
        release.assets?.some(asset => asset.name === location.assetName && asset.state === 'uploaded' &&
            asset.size === source.archiveSizeBytes && asset.digest === 'sha256:' + source.archiveSha256 &&
            asset.browser_download_url === location.archiveUrl) &&
        release.body?.includes(location.archiveUrl) && release.body.includes(source.archiveSha256);
}
