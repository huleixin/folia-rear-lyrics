import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {runCnbJson,cmdUploadExtraAsset,pushStaticManifestsToCnbGit,fullDownloadAndVerifyUrl} from './release-cli.mjs';
export async function publishTheme(flags){
 const channel=String(flags.channel||'private_beta');
 if(!['stable','private_beta'].includes(channel))throw Error('Unsupported theme channel');
 const file=path.resolve(String(flags.file||'')),meta=JSON.parse(fs.readFileSync(path.resolve(String(flags.metadata||'')),'utf8')),bytes=fs.readFileSync(file),sha=crypto.createHash('sha256').update(bytes).digest('hex');
 if(sha!==meta.sha256||!/^\d+\.\d+\.\d+$/.test(meta.themeVersion))throw Error('Local theme identity/hash mismatch');
 const tag=(channel==='stable'?'theme-v':'theme-private-beta-v')+meta.themeVersion,repo='tingyu-2026/releases',name='tingyu-theme-'+meta.themeVersion+'.zip';
 let release;try{release=runCnbJson(['releases','get-release-by-tag','--repo',repo,'--tag',tag]);}catch{}
 if(!release?.id){const note=path.join(path.dirname(file),'cnb-notes.txt');fs.writeFileSync(note,flags['notes-file']?fs.readFileSync(path.resolve(String(flags['notes-file'])),'utf8'):'听屿独立背屏主题 '+meta.themeVersion+'\n下载后请按听屿内教程手动替换安装。');release=runCnbJson(['releases','post-release','--repo',repo,'--tag-name',tag,'--target-commitish','main','--name','听屿背屏主题 '+meta.themeVersion+(channel==='private_beta'?'（内测）':''),'--body-file',note,...(channel==='private_beta'?['--prerelease']:[]),'--make-latest','false']);}
 const existing=(release.assets||[]).find(a=>a.name===name);
 if(!existing)await cmdUploadExtraAsset({'release-id':String(release.id),file,name});
 release=runCnbJson(['releases','get-release-by-tag','--repo',repo,'--tag',tag]);
 const asset=(release.assets||[]).find(a=>a.name===name);if(!asset)throw Error('Theme upload has no confirmed asset');
 const url=asset.browser_download_url||`https://cnb.cool/${repo}/-/releases/download/${tag}/${name}`;
 const verification=await fullDownloadAndVerifyUrl(url,sha,bytes.length);if(!verification.accessible)throw Error('Anonymous CNB theme download verification failed: '+verification.detail);
 const changelog=flags['notes-file']?fs.readFileSync(path.resolve(String(flags['notes-file'])),'utf8').trim():meta.changelog||(meta.themeVersion.startsWith('1.1.')?'修复原生息屏动画执行链，增加动画诊断与专辑缩略图，统一息屏外观；下载后仍需手动替换安装。':'保留上一版独立背屏主题，供手动回退。');
 const manifest={channel,themeVersion:meta.themeVersion,themeBuildId:meta.compatibilityThemeBuildId,rendererVersion:meta.rendererBuildId,protocolVersion:meta.protocolVersion,...(meta.aodStageIntegration?{stageCount:meta.stageCount,aodIntegrationStatus:meta.aodStageIntegration,aodHardwareVerified:false}:{}),minAppVersion:String(flags['min-app']||meta.minAppVersion||'1.5.238'),minVersionCode:Number(flags['min-code']||meta.minVersionCode||454),downloadUrl:url,fileSize:bytes.length,sha256:sha,publishedAt:new Date().toISOString(),changelog};
 const files={['themes/history/'+channel+'/'+meta.themeVersion+'.json']:JSON.stringify(manifest,null,2)};
 if(!flags['history-only'])files['themes/'+channel+'.json']=JSON.stringify(manifest,null,2);
 pushStaticManifestsToCnbGit(files,'chore(theme): '+channel+' '+meta.themeVersion);
 const manifestUrl='https://cnb.cool/'+repo+'/-/git/raw/main/'+(flags['history-only']?'themes/history/'+channel+'/'+meta.themeVersion+'.json':'themes/'+channel+'.json');
 let observed;for(let i=0;i<3;i++){const res=await fetch(manifestUrl,{headers:{'Cache-Control':'no-cache'}});if(res.ok){const body=await res.json();if(body.sha256===sha){observed=body;break;}}if(i<2)await new Promise(r=>setTimeout(r,1500));}if(!observed)throw Error('Published CNB manifest did not match the anonymous readback');
 const report={ok:true,channel,releaseId:String(release.id),tag,manifestUrl,manifest,verification};fs.writeFileSync(path.join(path.dirname(file),'cnb-release.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
