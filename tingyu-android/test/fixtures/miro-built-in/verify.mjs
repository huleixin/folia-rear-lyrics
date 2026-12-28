
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const root=process.env.MIRO_QA_DIR??path.join(process.env.TEMP??'.','miro-qa');
await fs.mkdir(root,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--disable-background-networking','--no-first-run']});
let results=[];
const base=process.env.MIRO_QA_BASE??'http://127.0.0.1:4392/test/fixtures/miro-built-in/index.html';
async function stats(page){
    return page.evaluate(()=>{
        const ink=document.querySelector('[data-miro-stage]'),paper=document.querySelector('[data-miro-paper]');
        const read=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const a=read(ink),b=read(paper);
        let inkCount=0,hash=0,left=ink.width,right=0,top=ink.height,bottom=0;
        for(let i=0;i<a.length;i+=4){if(a[i+3]>25){const pixel=i/4,x=pixel%ink.width,y=Math.floor(pixel/ink.width);inkCount++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}hash=(Math.imul(hash,31)+a[i]+a[i+1]*7+a[i+2]*13+a[i+3]*17)>>>0;}
        const p=(x,y)=>Array.from(b.subarray((Math.floor(y*(paper.height-1))*paper.width+Math.floor(x*(paper.width-1)))*4,(Math.floor(y*(paper.height-1))*paper.width+Math.floor(x*(paper.width-1)))*4+4));
        return {inkCount,hash,left:left/ink.width,right:right/ink.width,top:top/ink.height,bottom:bottom/ink.height,corners:[p(0,0),p(1,0),p(0,1),p(1,1)],inkSize:[ink.width,ink.height],paperSize:[paper.width,paper.height]};
    });
}
const waitChange=async(page,hash)=>{await page.waitForFunction(hash=>{
    const c=document.querySelector('[data-miro-stage]');if(!c)return false;
    const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let h=0;for(let i=0;i<a.length;i+=4)h=(Math.imul(h,31)+a[i]+a[i+1]*7+a[i+2]*13+a[i+3]*17)>>>0;
    return h!==hash;
},hash,{timeout:120000});};
async function open(viewport,query){
    const page=await browser.newPage({viewport,deviceScaleFactor:1});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{if(msg.type()==='error')console.log('browser-error',msg.text().slice(0,200))});
    await page.route('**/*',route=>{const u=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort()});
    await page.goto(base+query,{waitUntil:'domcontentloaded',timeout:180000});
    await page.locator('[data-miro-ready="true"]').waitFor({timeout:180000});
    await page.evaluate(async()=>{await document.fonts.ready;});
    await page.waitForTimeout(300);
    return {page,errors};
}
try{
 for(const [label,viewport,query] of [
    ['front-portrait',{width:393,height:852},''],
    ['front-landscape',{width:852,height:393},'?day'],
    ['rear-lsp',{width:526,height:462},'?rear=lsp'],
    ['rear-theme',{width:347,height:212},'?rear=theme'],
    ['rear-shizuku',{width:462,height:526},'?rear=shizuku'],
 ]){
    console.log('open',label);
    const {page,errors}=await open(viewport,query);
    const before=await stats(page);
    assert(before.inkCount>120,JSON.stringify({label,before}));
    assert(before.corners.every(x=>x[3]===255),label+' paper must fill entire panel');
    if(label.startsWith('rear')){
        assert(before.left>=.41&&before.right<=.97,label+' camera-safe actual alpha pixels');
        const top=label==='rear-lsp' ? .18 : .06,bottom=label==='rear-lsp' ? .80 : .94;
        assert(before.top>=top&&before.bottom<=bottom,label+' clock/gesture guard');
    }
    await page.screenshot({path:path.join(root,label+'-paper.png')});
    await page.evaluate(()=>window.miroFixture.setTime(4.75));await waitChange(page,before.hash);
    const full=await stats(page);assert(full.inkCount>before.inkCount,label+' growing lyric ink');
    await page.evaluate(()=>window.miroFixture.setTime(2.1));await waitChange(page,full.hash);
    const seek=await stats(page);assert(seek.inkCount<full.inkCount,label+' seek back not stale ink');
    await page.evaluate(()=>window.miroFixture.setTuning({swapTranslation:true}));await waitChange(page,seek.hash);
    const swap=await stats(page);assert(swap.hash!==seek.hash,label+' actual translation swap');
    await page.evaluate(()=>window.miroFixture.setTuning({snowNight:true}));
    await page.waitForFunction(old=>{const p=document.querySelector('[data-miro-paper]');if(!p)return false;const next=Array.from(p.getContext('2d').getImageData(0,0,1,1).data);return next[3]===255&&next.slice(0,3).some((v,i)=>Math.abs(v-old[i])>6);},swap.corners[0],{timeout:120000});
    const snow=await stats(page);assert(snow.inkCount>80,label+' snow lyric pixels');
    await page.screenshot({path:path.join(root,label+'-snow.png')});
    await page.evaluate(()=>window.miroFixture.setTuning({transparent:true}));
    await page.waitForFunction(()=>document.querySelector('[data-miro-paper]').getContext('2d').getImageData(0,0,1,1).data[3]===0);
    const transparent=await stats(page);assert(transparent.corners.every(p=>p[3]===0),label+' transparent paper');
    await page.evaluate(()=>window.miroFixture.changeSong());await waitChange(page,transparent.hash);
    const changed=await stats(page);assert(changed.inkCount>50,label+' new-track lyrics');
    await page.evaluate(()=>window.miroFixture.setVisible(false));
    await page.locator('[data-miro-stage]').waitFor({state:'detached'});
    assert.equal(errors.length,0,JSON.stringify(errors));results.push({label,before,full,seek,swap,snow,transparent,changed});
    await page.close();console.log('PASS',label);
 }
 const {page,errors}=await open({width:852,height:540},'?day&settings=1');
 const controls=page.locator('aside section');
 await controls.waitFor({timeout:120000});
 const snow=page.getByRole('switch',{name:'雪夜街道'});
 await snow.waitFor({timeout:120000});
 await snow.click();await page.waitForTimeout(100);
 assert.equal(await snow.getAttribute('aria-checked'),'true');
 const paper=page.getByRole('switch',{name:'背景透明'});
 await paper.click();await page.waitForTimeout(100);
 assert.equal(await snow.getAttribute('aria-checked'),'false');assert.equal(await paper.getAttribute('aria-checked'),'true');
 assert.equal(await page.evaluate(()=>document.querySelector('[data-miro-paper]').getContext('2d').getImageData(0,0,1,1).data[3]),0);
 await page.screenshot({path:path.join(root,'settings-transparent.png')});
 assert.equal(errors.length,0,JSON.stringify(errors));
 results.push({label:'settings-real-registry',snow:'toggles',transparent:'toggles+actual alpha',errors});
 await page.close();
 console.log('PASS settings');
}finally{await fs.writeFile(path.join(root,'result.json'),JSON.stringify(results,null,2));await browser.close();}
console.log(JSON.stringify(results.map(x=>({label:x.label,ink:x.before?.inkCount}))));
