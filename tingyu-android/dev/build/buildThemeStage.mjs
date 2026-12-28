import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {extractThemeStageRender} from './themeRegistryRender.mjs';
import {nebbiaStrokesPlugin} from '../nebbia/nebbiaStrokesPlugin.mjs';
import {THIRD_BATCH_METADATA} from '../../shared/workshopThirdBatch.mjs';

// Standalone, read-only upstream extraction. Vite cache/output and all generated files stay here.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const allStages=true;
const prod=root;
const widget=process.argv.includes('--desktop-widget');
const theme=path.join(root,'theme-stage');
const src=path.join(prod,'src'),nm=path.join(prod,'node_modules'),work=widget?path.join(root,'widget-demo'):theme;
const reportDir=widget?path.join(work,'build'):path.join(root,'.release-work/theme-mode');
const {build}=await import(pathToFileURL(path.join(nm,'vite/dist/node/index.js')).href);
const require=createRequire(path.join(prod,'package.json'));
const postcss=require('@tailwindcss/postcss'),autoprefixer=require('autoprefixer');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const norm=p=>p.replaceAll('\\','/');
const {themeSourceFingerprint,themeSharedSourceInputs}=await import('./themeSourceFingerprint.mjs');
const sourceFingerprint=await themeSourceFingerprint();
const themeVersion=process.env.TINGYU_THEME_VERSION||'1.2.10';
const standalone=process.env.TINGYU_THEME_STANDALONE==='1';
const buildId=standalone?'tingyu-theme-1.0.1-13ed6b230d15':'tingyu-theme-'+themeVersion+'-'+sourceFingerprint.slice(0,12);
await fs.mkdir(path.join(work,'generated'),{recursive:true});
await fs.writeFile(path.join(work,'generated/build.ts'),'export const RENDERER_BUILD_ID='+JSON.stringify(buildId+'-js')+';export const PROTOCOL_VERSION=2;');
await fs.writeFile(path.join(work,'generated/identity.json'),JSON.stringify({sourceFingerprint,themeBuildId:buildId+'-maml',htmlBuildId:buildId+'-html',rendererBuildId:buildId+'-js',deliveryBuildId:buildId,protocolVersion:2,version:themeVersion}));
await fs.mkdir(path.join(reportDir),{recursive:true});
const commonFile=path.join(src,'components/visualizer/backgrounds/common/entry.tsx'),text=await fs.readFile(commonFile,'utf8');
// Bound the verbatim expression by the next registry property; fail if the upstream shape changes.
const expressions=[...text.matchAll(/^    render:\s*([\s\S]*?),\r?\n    renderSettingsPanel:/gm)];
if(expressions.length!==1)throw Error('Original common background render property is ambiguous');
const render=expressions[0][1];
const locale=await fs.readFile(path.join(src,'i18n/locales/zh-CN.ts'),'utf8'),labels={};
for(const key of ['waitingForMusic','backToHome','previousTrack','nextTrack']){const m=locale.match(new RegExp('"'+key+'"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")'));if(!m)throw Error('Missing upstream label '+key);labels[key]=JSON.parse(m[1]);}
await fs.writeFile(path.join(work,'generated/i18n.ts'),`import i18next from 'i18next';\nimport {initReactI18next} from 'react-i18next';\ni18next.use(initReactI18next).init({lng:'zh-CN',fallbackLng:'zh-CN',initAsync:false,resources:${JSON.stringify({'zh-CN':{translation:{ui:labels,mobileLibrary:{play:'播放',pause:'暂停'},search:{error:'操作失败，请稍后重试'}}}})}});\nexport default i18next;\n`);
const imports=[`import React from 'react';`,`import {motion} from 'framer-motion';`,...['FluidBackground','GeometricBackground'].map(n=>`import ${n} from ${JSON.stringify(norm(path.join(src,'components/visualizer/backgrounds/common',n+'.tsx')))};`)];
await fs.writeFile(path.join(work,'generated/common-render.tsx'),imports.join('\n')+'\n// Verbatim render expression extracted from the upstream registry entry.\nexport default '+render+';\n');
await fs.writeFile(path.join(work,'generated/background-registry.ts'),`import render from './common-render';\nexport const DEFAULT_VISUALIZER_BACKGROUND_MODE='common';\nexport function getVisualizerBackgroundRegistryEntry(mode:string){if(mode!=='common')throw Error('Only original common background is packaged');return {mode:'common',render};}\n`);
const backgroundImports=[],backgroundEntries=[];
for(const background of ['common','latent','monet','nomand','sora']){
 const file=path.join(src,'components/visualizer/backgrounds',background,'entry.tsx'),original=await fs.readFile(file,'utf8');
 const matches=[...original.matchAll(/^    render:\s*([\s\S]*?),\r?\n    renderSettingsPanel:/gm)];if(matches.length!==1)throw Error('ambiguous background render '+background);
 const renderText=matches[0][1],imports=["import React from 'react';"];
 for(const match of original.matchAll(/^import\s+([^;]+?)\s+from\s+['"]([^'"]+)['"];?/gm)){
  const names=match[1].replace(/[{}]/g,'').split(/[,\s]+/).filter(n=>n&&n!=='type'&&n!=='React');
  if(names.some(n=>new RegExp('\\b'+n+'\\b').test(renderText))){let module=match[2];if(module.startsWith('.'))module=norm(path.resolve(path.dirname(file),module));imports.push('import '+match[1]+' from '+JSON.stringify(module)+';');}
 }
 const target=path.join(work,'generated/background-'+background+'.tsx');await fs.writeFile(target,imports.join('\n')+'\nexport default '+renderText+';');backgroundImports.push('import '+background+' from '+JSON.stringify('./background-'+background)+';');backgroundEntries.push(background+':{mode:'+JSON.stringify(background)+',render:'+background+'}');
}
await fs.writeFile(path.join(work,'generated/background-registry.ts'),backgroundImports.join('\n')+'\nconst entries={'+backgroundEntries.join(',')+'};export const DEFAULT_VISUALIZER_BACKGROUND_MODE="common";export function getVisualizerBackgroundRegistryEntry(mode:string){return (entries as any)[mode]||entries.common;}');
const host=path.join(theme,'adapters/host.tsx'),aliases=new Map([
 ['components/visualizer/backgrounds/registry.tsx',path.join(work,'generated/background-registry.ts')],
 ...(allStages?[['components/visualizer/VisualizerRenderer.tsx',widget?path.join(work,'web/Stage.tsx'):path.join(theme,'adapters/renderer.tsx')]]:[]),
 ['components/visualizer/videoLayer/VideoLayer.tsx',host],['mods/folium/registries/stageLayers.tsx',host],
 ['components/visualizer/pixiRuntimeHost.ts',path.join(theme,'adapters/pixiRuntimeHost.ts')],['services/graphicsDiagnostics.ts',host],['hooks/useAndroidMobilePlayerStage.ts',host],['utils/appSurface.ts',host],
 ['services/nativeChrome.ts',host],
 ['services/stageWorkshopBridge.ts',path.join(theme,'adapters/workshopBridge.ts')],
 ['services/diagnostics/diagnosticLog.ts',path.join(theme,'adapters/workshopDiagnostics.ts')],['i18n/config.ts',path.join(work,'generated/i18n.ts')],
].map(([key,value])=>[norm(path.join(src,key)),value]));
const captured=new Map(),substitutions=[];
const declared=(await fs.readFile(path.join(src,'types/visualizerModes.ts'),'utf8')).split('export const BUILTIN_VISUALIZER_MODES = [')[1].split('] as const;')[0].match(/'[^']+'/g).map(x=>x.slice(1,-1));
const stageIds=allStages?declared:['classic'];
const actual=[];for(const name of await fs.readdir(path.join(src,'components/visualizer'))){try{const entry=await fs.readFile(path.join(src,'components/visualizer',name,'entry.tsx'),'utf8');const mode=entry.match(/mode:\s*'([^']+)'/);if(mode)actual.push(mode[1]);}catch{}}
if(JSON.stringify([...declared].sort())!==JSON.stringify([...stageIds].sort())||JSON.stringify([...actual].sort())!==JSON.stringify([...stageIds].sort()))throw Error('Theme stage inventory differs from the current registry');
const nativeModes=(await fs.readFile(path.join(root,'android/app/src/main/java/io/github/huleixin/tingyu/ThemeRearData.java'),'utf8')).match(/MODES=\{([^}]+)\}/)[1].match(/"[^"]+"/g).map(x=>x.slice(1,-1));
if(JSON.stringify(nativeModes)!==JSON.stringify(stageIds))throw Error('Native/theme stage protocol order mismatch');
const stageMetadata=[];
for(const mode of stageIds){
 const entry=path.join(src,'components/visualizer',mode,'entry.tsx');
 const extracted=await extractThemeStageRender(entry);
 stageMetadata.push(extracted.metadata);
 await fs.writeFile(path.join(work,'generated/stage-'+mode+'.tsx'),extracted.code);
 const relative=norm(path.relative(prod,entry)),bytes=Buffer.from(extracted.source);
 captured.set(relative,{path:relative,sha256:hash(bytes),bytes:bytes.length});
}
if(widget){
 const stages=stageMetadata.sort((a,b)=>a.order-b.order).map(({mode,order,labelKey,labelFallback})=>{
  if(!Number.isFinite(order)||!labelKey?.startsWith('ui.')||!labelFallback)throw Error('Invalid registry metadata: '+mode);
  const key=labelKey.slice(3);
  const match=locale.match(new RegExp('"'+key+'"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")'));
  return {id:mode,name:match?JSON.parse(match[1]):labelFallback};
 });
 if(new Set(stageMetadata.map(x=>x.order)).size!==stages.length)throw Error('Ambiguous stage order');
 await fs.writeFile(path.join(work,'generated/catalog.json'),JSON.stringify({defaultStage:'lumiere',stages},null,2));
}
await fs.writeFile(path.join(work,'generated/stage-loaders.ts'),'export const loaders={'+stageIds.map(mode=>JSON.stringify(mode)+':()=>import('+JSON.stringify('./stage-'+mode)+')').join(',')+'} as const;');
const sources=[...stageIds.map(x=>'components/visualizer/'+x),'components/visualizer/backgrounds','components/visualizer/GlowWord.tsx','components/visualizer/wordGlow.ts','components/visualizer/glowWordVariants.ts','components/visualizer/VisualizerShell.tsx','components/visualizer/VisualizerSubtitleOverlay.tsx','components/visualizer/RearFittedContent.tsx','components/visualizer/RearStageReadingArea.tsx','components/visualizer/workshop'];
let moduleCount=0;
const extraction={name:'tingyu-read-only-extraction',enforce:'pre',
 resolveId(source,importer){
  if(source==='pixi.js/unsafe-eval')return path.join(nm,'pixi.js/lib/unsafe-eval/init.mjs');
  if(source==='lucide-react/dynamicIconImports'){substitutions.push({from:source,to:'adapters/icons.ts',reason:'default theme has no custom icons'});return path.join(theme,'adapters/icons.ts');}
  let p=source.startsWith('@tingyu/')?path.join(src,source.slice(8)):path.isAbsolute(source)?source:source.startsWith('.')&&importer?path.resolve(path.dirname(importer.split('?')[0]),source):null;
  if(!p)return;
  for(const suffix of ['','.tsx','.ts','.js']){const target=aliases.get(norm(p+suffix));if(target){substitutions.push({from:norm(p+suffix),to:norm(target)});return target;}}
 },
 async load(id){
  const p=id.split('?')[0],absolute=norm(p);
  const own=[src,path.join(root,'assets'),path.join(root,'public'),theme].some(base=>absolute.startsWith(norm(base)+'/'))||themeSharedSourceInputs.some(relative=>absolute===norm(path.join(root,relative)));
  if(!own||absolute.includes('/theme-stage/generated/')||absolute.includes('/theme-stage/dist/'))return;
  let bytes;try{bytes=await fs.readFile(p);}catch{return;}
  const rel=norm(path.relative(prod,p));captured.set(rel,{path:rel,sha256:hash(bytes),bytes:bytes.length});
  // Record binary imports without intercepting Vite's asset loader. MJS is corresponding source.
  if(/\.(tsx?|jsx?|mjs|mts|css|json)$/.test(p))return bytes.toString('utf8');
 },
 transform(code,id){if(norm(id.split('?')[0])===norm(path.join(src,'index.css'))){if(!code.includes('@layer folium-mods;'))throw Error('Cannot locate CSS source boundary');return code.replace('@import "tailwindcss";','@import "tailwindcss" source(none);').replace('@layer folium-mods;',sources.map(p=>`@source ${JSON.stringify(norm(path.join(src,p)))};`).join('\n')+'\n@layer folium-mods;');}},
 async generateBundle(_,bundle){
  const modules=[];for(const item of Object.values(bundle))if(item.type==='chunk')for(const [id,info]of Object.entries(item.modules)){if(info.renderedLength>0)modules.push({id:norm(id),renderedLength:info.renderedLength});}
  const forbidden=modules.filter(x=>/\/src\/(App\.tsx|services\/(onlineMusic\/|stageWorkshopBridge\.|nativeChrome\.|diagnostics\/diagnosticLog\.|proAuth|account|payment)|stores\/usePlaybackStore\.|library\/)/.test(x.id));
  if(forbidden.length)throw Error('Application graph leaked into standalone stage: '+JSON.stringify(forbidden));
  moduleCount=modules.length;
  // Advertise the declarative ABI only when the actual shared validator and draw path are bundled.
  if(!widget){for(const expected of ['shared/workshopDeclarativeScene.mjs','src/components/visualizer/workshop/drawDeclarativeScene.ts']){if(!modules.some(m=>m.id.split('?')[0]===norm(path.join(root,expected))))throw Error('Declarative scene renderer source absent: '+expected);}}
  this.emitFile({type:'asset',fileName:'module-audit.json',source:JSON.stringify({modules,forbidden,modes:stageIds,...(!widget?{workshopDeclarativeSceneAbi:1}:{})},null,2)});
  if(stageIds.includes('tune')){
   const files=Object.keys(bundle);
   const font=files.find(name=>name.endsWith('/fusion-pixel-10px.fpx'));
   const stage=files.find(name=>/^assets\/stage-tune-.*\.js$/.test(name));
   if(!stage||!font)throw Error('Incomplete Theme Tune payload: stage module or pixel font missing');
   const licenses=['ark-pixel-OFL.txt','boutique-bitmap-9x9-OFL.txt','fusion-pixel-OFL.txt','galmuri-OFL.txt'];
   for(const name of licenses){
    const relative='public/licenses/tune/'+name,raw=await fs.readFile(path.join(root,relative));
    captured.set(relative,{path:relative,sha256:hash(raw),bytes:raw.length});
    this.emitFile({type:'asset',fileName:'licenses/tune/'+name,source:raw});
   }
   const workshopIds=['ext:cloudy.huanjing','ext:zilux.pixel-journey','ext:folium.moonfall','ext:wjk.sweet-lyrics','ext:tingyu.hz52','ext:tingyu.iron-time','ext:tingyu.word-tide','ext:tingyu.vinyl'];
   const workshopModules=widget?{}:Object.fromEntries(['SceneShiftStage','PixelJourneyStage','MoonfallStage','SweetLyricsStage','SecondBatchStage','SecondBatchStage','SecondBatchStage','SecondBatchStage'].map((name,i)=>{const chunk=files.find(f=>f.startsWith('assets/'+name+'-')&&f.endsWith('.js'));if(!chunk)throw Error('Workshop compiled renderer absent: '+name);return [workshopIds[i],chunk];}));
   if(!widget){
    for(const [id,meta] of Object.entries(THIRD_BATCH_METADATA)){
      const chunk=files.find(f=>f.startsWith('assets/'+meta.slug+'-')&&f.endsWith('.js'));if(!chunk)throw Error('Reviewed compiled renderer absent: '+meta.slug);
      workshopIds.push(id);workshopModules[id]=chunk;
    }
   }
   const workshopLicenses=widget?[]:['scene-shift-AGPL.txt','scene-shift-NOTICE.txt','pixel-journey-AGPL.txt','pixel-journey-NOTICE.txt','moonfall-AGPL.txt','moonfall-NOTICE.txt','sweet-lyrics-MIT.txt','sweet-font-OFL.txt','crypto-js-MIT.txt','hz52-AGPL.txt','hz52-NOTICE.txt','iron-time-MIT.txt','iron-time-NOTICE.txt','word-tide-NOTICE.txt','vinyl-disc-MIT.txt','vinyl-disc-NOTICE.txt','word-tide-AGPL.txt',...['cinerama','cocteau-dreams','huayu','visualizer-jump','wave-light','zhaixing'].map(slug=>'third-'+slug+'-LICENSE.txt'),...['letterpress','stellar-stub','sandglint','lizi-665-color-gazette','lizi-663-spring-verse','lizi-664-deep-specimen'].flatMap(slug=>['fourth-'+slug+'-LICENSE.txt','fourth-'+slug+'-NOTICE.txt'])];
   for(const name of workshopLicenses){const relative='public/licenses/workshop/'+name,raw=await fs.readFile(path.join(root,relative));captured.set(relative,{path:relative,sha256:hash(raw),bytes:raw.length});this.emitFile({type:'asset',fileName:'licenses/workshop/'+name,source:raw});}
   this.emitFile({type:'asset',fileName:'stage-capabilities.json',source:JSON.stringify({
    protocolVersion:2,rendererBuildId:buildId+'-js',supportedStages:stageIds,
    tune:{stage,font,licenses:licenses.map(name=>'licenses/tune/'+name)},
    ...(!widget?{workshopThemeAbi:1,workshopDeclarativeSceneAbi:1,workshopStages:workshopIds,workshop:{modules:workshopModules,licenses:workshopLicenses.map(name=>'licenses/workshop/'+name)}}:{})
   },null,2)});
  }
 }
};
await build({root:work,configFile:false,publicDir:false,cacheDir:path.join(work,allStages?'.vite-all-cache':'.vite-cache'),base:'./',
 plugins:[extraction,nebbiaStrokesPlugin()],resolve:{alias:[{find:'@tingyu',replacement:src},{find:'@',replacement:src},...['react','react-dom','framer-motion','react-i18next','i18next'].map(n=>({find:new RegExp('^'+n.replaceAll('-','\\-')+'(?=/|$)'),replacement:norm(path.join(nm,n))}))]},
 css:{postcss:{plugins:[postcss({base:work}),autoprefixer()]}},
 build:{outDir:path.join(work,allStages?'dist':'dist'),emptyOutDir:true,cssCodeSplit:false,sourcemap:false,minify:true,
   ...(allStages?{rollupOptions:{input:widget?['index.html','control.html'].map(name=>path.join(work,name)):path.join(work,'index.html'),output:{entryFileNames:'assets/[name]-[hash].js',chunkFileNames:'assets/[name]-[hash].js',assetFileNames:'assets/[name][extname]'}}}:{lib:{entry:path.join(work,'entry.tsx'),name:'TingyuOriginalClassic',formats:['iife'],fileName:()=> 'stage.js',cssFileName:'classic'},rollupOptions:{output:{inlineDynamicImports:true,assetFileNames:'[name][extname]'}}})},
 define:{'process.env.NODE_ENV':JSON.stringify('production'),'import.meta.env.VITE_TINGYU_GRAPHICS_DIAGNOSTICS':'false'}
});
// The original registry entry itself is provenance even though only its render expression ships.
captured.set('src/components/visualizer/backgrounds/common/entry.tsx',{path:'src/components/visualizer/backgrounds/common/entry.tsx',sha256:hash(Buffer.from(text)),bytes:Buffer.byteLength(text)});
const upstream=path.join(widget?reportDir:work,'upstream');
const dst=path.join(upstream,'src/components/visualizer/backgrounds/common/entry.tsx');await fs.mkdir(path.dirname(dst),{recursive:true});await fs.writeFile(dst,text);
// PostCSS reads imported CSS itself, outside Rollup's load hook. Preserve its provenance too.
for(const relative of ['src/styles/tingyuTokens.css']){const raw=await fs.readFile(path.join(prod,relative));captured.set(relative,{path:relative,sha256:hash(raw),bytes:raw.length});const copy=path.join(upstream,relative);await fs.mkdir(path.dirname(copy),{recursive:true});await fs.writeFile(copy,raw);}
if(!widget){
 // Record both executable scene contracts and type declarations, including files Vite does not load.
 for(const relative of themeSharedSourceInputs){const raw=await fs.readFile(path.join(prod,relative));const sha256=hash(raw),previous=captured.get(relative);if(previous&&previous.sha256!==sha256)throw Error('Shared source changed during extraction: '+relative);captured.set(relative,{path:relative,sha256,bytes:raw.length});}
 const captureTree=async relative=>{const base=path.join(prod,relative);for(const item of await fs.readdir(base,{withFileTypes:true})){const name=norm(path.join(relative,item.name));if(item.isDirectory())await captureTree(name);else if(item.isFile()){const raw=await fs.readFile(path.join(prod,name));captured.set(name,{path:name,sha256:hash(raw),bytes:raw.length});}}};
 for(const relative of ['third_party/workshop/scene-shift','third_party/workshop/pixel-journey','third_party/workshop/moonfall'])await captureTree(relative);
 for(const name of await fs.readdir(path.join(src,'components/visualizer/workshop'))){if(name.endsWith('.d.mts')){const relative='src/components/visualizer/workshop/'+name,raw=await fs.readFile(path.join(prod,relative));captured.set(relative,{path:relative,sha256:hash(raw),bytes:raw.length});}}
}
const pkg=JSON.parse(await fs.readFile(path.join(prod,'package.json'),'utf8'));
const manifest={productionRoot:prod,version:pkg.version,androidVersionCode:pkg.androidVersionCode,stageIds,allStages,...(!widget?{workshopDeclarativeSceneAbi:1}:{}),sourceFiles:[...captured.values()].sort((a,b)=>a.path.localeCompare(b.path)),sourceFileCount:captured.size,moduleCount,visualRewrites:[],adapters:[...new Map(substitutions.map(x=>[x.from,x])).values()],commonRenderSha256:hash(Buffer.from(render)),cssBuildAdaptation:'original index.css; restrict Tailwind utility discovery to selected stages, without changing visual rules',backgroundMode:'common',fontProfile:'original DEFAULT_THEME sans; unmodified fontStacks.ts; system fallback same as original',hardwareVerified:false};
for(const item of manifest.sourceFiles){const original=await fs.readFile(path.join(prod,item.path));if(hash(original)!==item.sha256)throw Error('Upstream file changed during extraction: '+item.path);}
await fs.writeFile(path.join(reportDir,'source-manifest.json'),JSON.stringify(manifest,null,2));

console.log(JSON.stringify({files:captured.size,modules:moduleCount,visualRewrites:0,version:pkg.version}));


