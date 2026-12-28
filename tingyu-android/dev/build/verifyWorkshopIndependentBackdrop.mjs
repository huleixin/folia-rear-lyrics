import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
// Run against the committed compiled renderers in the silent third-batch fixture.
// Real selected native Latent renderer, theme-color fallback, and a simulated outer rear wallpaper.
const out=resolve(process.argv[2]??'test-results/workshop-independent-background');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader-webgl','--enable-webgl','--ignore-gpu-blocklist']});
const report=[];
const slugs=['lizi-665-color-gazette','lizi-663-spring-verse','lizi-664-deep-specimen'];
const sizes=[['front',393,852],['rear',765,462],['theme',526,462],['lsp',526,462]];
async function evidence(page,slug,host,mode,theme){
    const expectLayer=mode==='latent'||mode==='common';
    await page.evaluate(x=>window.workshopFixture.backdrop(x),mode);
    await page.evaluate(x=>window.workshopFixture.colors(x),theme);
    await page.waitForFunction(({layer,mode,theme})=>{
        const r=document.querySelector('[data-workshop-third]');
        const l=r?.querySelector('[data-workshop-independent-background]');
        return r&&Boolean(l)===layer&&
            getComputedStyle(r).backgroundColor=== (mode==='inherited'?'rgba(0, 0, 0, 0)':theme==='light'?'rgb(245, 243, 237)':'rgb(16, 16, 24)');
    },{layer:expectLayer,mode,theme});
    await page.waitForTimeout(650);
    const screenshot=await page.screenshot({path:resolve(out,[slug,host,mode,theme].join('-')+'.png')});
    const pixels=await page.evaluate(async png=>{
       const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
       const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);
       const samples=[];for(const [px,py] of [[.025,.03],[.025,.5],[.025,.96],[.97,.03],[.97,.96]])samples.push([...x.getImageData(Math.floor(c.width*px),Math.floor(c.height*py),1,1).data]);
       return samples;
    },screenshot.toString('base64'));
    const dom=await page.locator('[data-workshop-third]').evaluate(r=>{
        const layer=r.querySelector('[data-workshop-independent-background]');
        const s=r.querySelector('[data-workshop-stage]');
        return {background:getComputedStyle(r).backgroundColor,layer:!!layer,children:layer?.childElementCount??0,line:s?.getAttribute('data-workshop-line')};
    });
    if(dom.layer!==expectLayer||expectLayer&&!dom.children||dom.line!=='0')throw Error('incorrect-layer-ownership-or-lyrics');
    if(mode==='inherited'&&dom.background!=='rgba(0, 0, 0, 0)')throw Error('foreground-covered-outer-wallpaper');
    if(mode==='none'&&dom.background!==(theme==='light'?'rgb(245, 243, 237)':'rgb(16, 16, 24)'))throw Error('fallback-theme-mismatch');
    return {mode,theme,pixels,dom};
}
try{
 for(const slug of slugs)for(const [host,width,height] of sizes){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
    try{
       const target=host==='front'?'front':'rear';
       await page.goto('http://127.0.0.1:4183/test/fixtures/workshop-third-batch/render.html?stage='+slug+'&target='+target+'&host='+host+'&backdrop=none',{waitUntil:'domcontentloaded',timeout:60000});
       await page.waitForFunction(()=>document.body.dataset.ready==='true'||document.body.dataset.failed==='true',{},{timeout:30000});
       if(await page.evaluate(()=>document.body.dataset.failed==='true'))throw Error('surface-failed');
       const a=await evidence(page,slug,host,'none','hexDark');
       const b=await evidence(page,slug,host,'none','light');
       const c=await evidence(page,slug,host,'latent','hexDark');
       const d=await evidence(page,slug,host,'inherited','hexDark');
       if(JSON.stringify(a.pixels)===JSON.stringify(c.pixels)||JSON.stringify(a.pixels)===JSON.stringify(d.pixels))throw Error('foreground-covered-background-pixels');
       if(errors.length)throw Error(errors.join('; '));
       report.push({slug,host,ok:true,states:[a,b,c,d]});
    }catch(e){report.push({slug,host,ok:false,error:String(e),errors});}
    finally{await page.close(); console.log(JSON.stringify(report.at(-1)));}
 }
}finally{await browser.close();await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}
if(report.some(x=>!x.ok))process.exitCode=1;
