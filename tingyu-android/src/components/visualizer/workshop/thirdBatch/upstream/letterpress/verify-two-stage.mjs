import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const here=dirname(fileURLToPath(import.meta.url)),repo=resolve(here,'../../../../../../..');
const upstream=resolve(here,'..'),original=resolve(repo,'third_party/workshop-third-batch');
const out=resolve(process.argv[2]??'test-results/workshop-audit-a'); await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost'),p=url.pathname.split('/').filter(Boolean);
 if(p.length===0){res.writeHead(200,{'content-type':'text/html'});return res.end('<!doctype html><meta charset=utf-8><style>html,body,#stage{margin:0;position:absolute;inset:0;overflow:hidden;background:#142131}</style><div id=stage></div>');}
 const [kind,slug,...file]=p;if(!['patched','original'].includes(kind)||!['letterpress','stellar-stub'].includes(slug)||file.some(x=>x==='..'||x==='.'||x.includes('\\')))throw Error('path');
 const base=kind==='patched'?resolve(upstream,slug):slug==='stellar-stub'&&process.argv[3]?resolve(process.argv[3],slug):resolve(original,slug,'original');const selected=resolve(base,...file);if(!selected.startsWith(base+'\\')&&!selected.startsWith(base+'/'))throw Error('path');
 res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});res.end(await readFile(selected));
 }catch{if(!res.headersSent)res.writeHead(404);res.end('Not found');}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port=server.address().port,base=`http://127.0.0.1:${port}`;
const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
const track=[{fullText:'星光驶过远方的车窗',translation:'A distant window glows',startTime:0,endTime:4},{fullText:'夜色把记忆写在纸上',translation:'Memories on paper',startTime:6,endTime:10},{fullText:'听见微风与心跳',startTime:11,endTime:14},{fullText:'星光驶过远方的车窗',startTime:15,endTime:20}].map(l=>({...l,words:[...l.fullText].map((text,i,a)=>({text,startTime:l.startTime+(i/a.length)*(l.endTime-l.startTime),endTime:l.startTime+((i+1)/a.length)*(l.endTime-l.startTime)}))}));
const report=[];
try{for(const slug of ['letterpress','stellar-stub']){
 const meta=JSON.parse(await readFile(join(upstream,slug,'stageMeta.json'),'utf8'));
 for(const [profile,w,h,safe,kind] of [['front',393,852,{left:0,top:0,width:393,height:852},'patched'],['landscape',765,462,{left:0,top:0,width:765,height:462},'patched'],['rear',526,462,{left:90,top:72,width:425,height:270},'patched'],['thumbnail',320,200,{left:0,top:0,width:320,height:200},'patched'],['reference',765,462,{left:0,top:0,width:765,height:462},'original']]){
 if(slug==='stellar-stub'&&kind==='original'&&!process.argv[3]){report.push({slug,profile,skipped:'Provide a private exact upstream reference checkout as argv[3] to compare unused game-inspired original artwork.'});continue;}
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 try{
 await page.goto(base);
 const settings=Object.fromEntries(meta.schema.settings.map(s=>[s.id,s.default]));
 await page.evaluate(async({slug,kind,settings,safe,track,w,h})=>{
 const {default:activate}=await import(`/${kind}/${slug}/client.mjs`);let entry,time=2.25,staticMode=false,visible=true,disposed=false,showText=true;const on={time:new Set(),frame:new Set(),resize:new Set(),change:new Set()};
 const reg=(set,fn)=>{set.add(fn);return()=>set.delete(fn)};
 const theme={primaryColor:'#f8eddc',accentColor:'#eec97a',secondaryColor:'#bacfe5',backgroundColor:'#142131',isDaylight:false,wordColors:[{word:'星光',color:'#8af8f2'}]};
 const host={env:{context:'preview'},host:{folium:{minor:10}},registries:{visualizers:{register:e=>entry=e}},log:{info(){},warn(){},error(){}},theme:{resolveFontStack:()=>"'Microsoft YaHei',sans-serif",resolveFontWeight:()=>600},lyrics:{getLineRenderEndTime:l=>l.endTime,buildWordColorRanges:()=>[]}};
 activate(host);if(!entry?.mount)throw Error('missing renderer');
 const context={lines:track,get lyricDocumentKey(){return JSON.stringify(track)},song:{id:'test',title:'Silent sample',artist:'Synthetic'},seed:'fixture',get staticMode(){return staticMode},isPreview:true,get staticLineIndex(){return Math.max(0,track.findLastIndex(l=>l.startTime<=time));},lyricTime:{get:()=>time},getSettings:()=>settings,getDisplay:()=>({lyricsFontScale:1,subtitleFontScale:1,showText,showSubtitleTranslation:true,subtitleContentMode:'translation'}),getTheme:()=>theme,getSurface:()=>({target:safe.left?'rear':'front',transparent:!!settings.transparentBackground,hostBackground:true,dprLimit:1,safeArea:safe,backdropColor:theme.backgroundColor}),getDuration:()=>24,getCoverUrl:()=>null,isPaused:()=>true,getLineIndex:()=>context.staticLineIndex,audio:{getPower:()=>0.3,getBands:()=>({bass:.3,lowMid:.2,mid:.2,vocal:.2,treble:.1})},onLyricTime:fn=>reg(on.time,fn),onFrame:fn=>reg(on.frame,fn),onResize:fn=>{const off=reg(on.resize,fn);fn({width:w,height:h});return off;},onChange:fn=>reg(on.change,fn)};
 const container=document.querySelector('#stage');const release=entry.mount(container,context);
 function tick(t){if(disposed)return;time=t;for(const fn of on.time)fn(t);for(const fn of on.frame)fn(t*1000);if(kind==='patched'){container.getBoundingClientRect();const line=track[context.staticLineIndex];const age=Math.max(0,(t-line.startTime)*1000);for(const animation of container.getAnimations({subtree:true})){animation.pause();animation.currentTime=age;}}}
 window.fixture={tick,settings,refresh(){for(const fn of on.change)fn();tick(time)},show(v){showText=v;this.refresh()},still(v){staticMode=v;this.refresh()},dispose(){disposed=true;release?.();for(const set of Object.values(on))set.clear();}};tick(time);
 },{slug,kind,settings,safe,track,w,h});
 if(kind==='original'){await page.waitForTimeout(400);await page.evaluate(()=>window.fixture.tick(2.25));await page.waitForTimeout(500);await page.screenshot({path:join(out,`${slug}-${profile}.png`)});report.push({slug,profile,errors});continue;}
 await page.evaluate(()=>window.fixture.tick(2.25));await page.waitForTimeout(50);const png=await page.screenshot({path:join(out,`${slug}-${profile}.png`)});await page.waitForTimeout(120);const same=png.equals(await page.screenshot());
 const facts=await page.evaluate(({slug})=>{
 const root=document.querySelector(slug==='letterpress'?'[data-workshop-letterpress]':'[data-workshop-reunion]');
 const rect=el=>{if(!el)return null;const r=el.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}};
 const node=slug==='letterpress'?root?.querySelector('.lp-paper.is-active'):root?.querySelector('.stellar-current');
 const current=slug==='letterpress'?root?.querySelector('.lp-paper.is-active .lp-main'):node;
 return{root:rect(root),active:rect(node),text:current?.textContent,visibleLetterpress:root?.querySelectorAll('.lp-paper.is-active .lp-sung').length,canvas:rect(root?.querySelector('canvas')),ticket:rect(root?.querySelector('svg')),flights:root?.querySelectorAll('.lp-fly').length};
 },{slug});
 if(!facts.root?.w||!facts.active?.w||!facts.text?.includes('星光'))throw Error('active lyric missing: '+JSON.stringify(facts));
 if(kind==='patched'&&!same)throw Error('paused image changed');
 if(slug==='letterpress'&&facts.visibleLetterpress===0)throw Error('word-level lyric missing');
 const before=png;await page.evaluate(()=>window.fixture.tick(7));const next=await page.screenshot({path:join(out,`${slug}-${profile}-next.png`)});
 if(before.equals(next))throw Error('no motion or transition');
 await page.evaluate(()=>window.fixture.tick(2.25));await page.evaluate(()=>window.fixture.show(false));await page.waitForTimeout(25);
 if(slug==='stellar-stub'){for(const world of ['snow-city','cloud-harbor','clock-city']){await page.evaluate(world=>{window.fixture.settings.world=world;window.fixture.show(true);window.fixture.refresh();window.fixture.tick(7);},world);await page.screenshot({path:join(out,`${slug}-${profile}-${world}.png`)});}}
 if(slug==='letterpress'){await page.evaluate(()=>{window.fixture.settings.scatter=true;window.fixture.settings.accumulate=true;window.fixture.show(true);window.fixture.refresh();window.fixture.tick(7.25)});await page.screenshot({path:join(out,`${slug}-${profile}-scatter.png`)});}
 await page.evaluate(()=>window.fixture.dispose());if(await page.locator('#stage > *').count())throw Error('cleanup failed');
 if(errors.length)throw Error(errors.join(';'));
 report.push({slug,profile,ok:true,same,facts,sha:createHash('sha256').update(before).digest('hex')});
 }catch(e){report.push({slug,profile,ok:false,error:String(e),errors});await page.screenshot({path:join(out,`${slug}-${profile}-FAILED.png`)}).catch(()=>{});}finally{await page.close()}
 }}}finally{await browser.close();server.close();await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
if(report.some(r=>r.ok===false))process.exitCode=1;
