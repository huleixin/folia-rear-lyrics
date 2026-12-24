import {test,expect} from './fixtures';
import {rearStageConfig} from './rearStageFixture';
import {readFile} from 'node:fs/promises';
import {resolve,relative,extname} from 'node:path';

// Run the actual Shizuku rear document/iframe at its finite app-owned origin.
// Only the existing native DTO endpoint and local dev asset transport are mocked.
// This is silent synthetic data; never loads external artwork or music.
test('Shizuku cold Workshop never mounts builtin during registry or lazy chunk wait',async({page,baseURL})=>{
    test.setTimeout(150_000);
    const origin='https://rear.folia.local',dev=baseURL??'http://127.0.0.1:4173';
    let pending=true,ready=0,requestedLazy=false;let releaseLazy:()=>void=()=>undefined;
    const waitLazy=new Promise<void>(resolve=>{releaseLazy=resolve;});
    const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
    const cfg={...rearStageConfig('classic'),playbackSongKey:'fixture',playbackEpoch:'fixture#1',playbackSessionId:'speaker'};
    const owner={engine:'media3',songKey:'fixture',epoch:'fixture#1',outputSessionId:'speaker',sessionId:'native',eventRevision:1,title:'Fixture',positionMs:1000,durationMs:100000,playing:false};
    const raw={manifest:{schemaVersion:1,id:'ext:qa.geometry',versionCode:1,hostApi:1,entryType:'declarative-v1',entryPath:'stage.json',targets:['front','rear'],backends:['web'],visual:{audioReactive:false}},stage:{renderer:'lyrics-geometry-v1',color:'#EEF2FF',accentColor:'#6E74C9',backgroundColor:'#101631',shape:'circle'},parameters:{scale:1.5,audioReactive:false},generation:7,scope:'manual'};
    await page.route(origin+'/**',async route=>{
        const u=new URL(route.request().url());
        if(u.pathname==='/__folia_rear/state')return route.fulfill({json:{revision:1,config:cfg,owner,track:owner,workshopRearPending:pending,workshopRearStage:pending?null:raw,
            clock:{currentTime:1,duration:100,playerState:'PAUSED',playbackRate:1,sentAtMs:Date.now(),playbackSongKey:owner.songKey,playbackSessionId:owner.outputSessionId,playbackEpoch:owner.epoch}}});
        if(u.pathname==='/__folia_rear/ready'){ready++;return route.fulfill({json:{}});}
        if(u.pathname.startsWith('/__folia_rear/'))return route.fulfill({json:{}});
        if(/\/WorkshopStageRenderer(?:\.tsx|-[^/]+\.js)$/.test(u.pathname)){requestedLazy=true;await waitLazy;}
        const staticRoot=process.env.TINGYU_REAR_STATIC_ROOT;
        if(staticRoot){const root=resolve(staticRoot),file=resolve(root,'.'+decodeURIComponent(u.pathname)),rel=relative(root,file);if(rel.startsWith('..')||rel.includes(':'))return route.fulfill({status:404});
            const types:Record<string,string>={'.js':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
            try{return route.fulfill({status:200,contentType:types[extname(file)]??'application/octet-stream',body:await readFile(file)});}catch{return route.fulfill({status:404});}
        }
        const response=await fetch(new URL(u.pathname+u.search,dev),{signal:AbortSignal.timeout(90_000)});
        const headers=Object.fromEntries(response.headers);delete headers['content-encoding'];delete headers['content-length'];
        return route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
    });
    try{
        await page.setViewportSize({width:526,height:462});await page.goto(origin+'/rear-lyrics.html',{waitUntil:'domcontentloaded'});
        const frame=page.frameLocator('iframe');
        await expect(frame.locator('[data-workshop-rear-pending=true]')).toBeVisible();
        expect(await frame.locator('[data-visualizer-mode=classic]').count()).toBe(0);
        expect(await frame.locator('canvas').count()).toBe(0);expect(ready).toBe(0);
        pending=false;await expect.poll(()=>requestedLazy).toBe(true);
        // Native descriptor is ready but lazy renderer code is intentionally blocked.
        expect(await frame.locator('[data-visualizer-mode=classic]').count()).toBe(0);
        expect(await frame.locator('canvas').count()).toBe(0);expect(ready).toBe(0);
        releaseLazy();await expect(frame.locator('canvas[data-workshop-stage="ext:qa.geometry"]')).toBeVisible();
        await expect.poll(()=>ready).toBeGreaterThan(0);expect(errors).toEqual([]);
    } finally{releaseLazy();}
});
