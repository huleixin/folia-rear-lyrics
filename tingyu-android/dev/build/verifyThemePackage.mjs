import fs from 'node:fs/promises';import path from 'node:path';import {root} from './themeSourceFingerprint.mjs';
const base=path.join(root,'android/app/src/main/assets/theme');const meta=JSON.parse(await fs.readFile(path.join(base,'metadata.json'),'utf8'));
try{await fs.access(path.join(base,'tingyu-theme.zip'));throw Error('Production APK must not embed a theme ZIP');}catch(e){if(e.code!=='ENOENT')throw e;}
const allowedFeeds=['stable','private_beta'].map(channel=>`https://cnb.cool/tingyu-2026/releases/-/git/raw/main/themes/${channel}.json`);
if(meta.protocolVersion!==2||!allowedFeeds.includes(meta.manifestUrl))throw Error('Invalid theme distribution protocol/feed');
const java=await fs.readFile(path.join(root,'android/app/src/main/java/io/github/huleixin/tingyu/ThemeRearBuild.java'),'utf8');if(!java.includes(meta.manifestUrl)||!java.includes('PROTOCOL=2'))throw Error('Native theme protocol/feed mismatch');
console.log('[theme-assets] Online-only distribution verified; APK has no dependency on local theme ZIP/dist');
