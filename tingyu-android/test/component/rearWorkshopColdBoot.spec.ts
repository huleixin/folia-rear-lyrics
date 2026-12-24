import {test,expect} from './fixtures';
import {rearStageConfig} from './rearStageFixture';

// Run the actual Shizuku rear document/iframe at its finite app-owned origin.
// Only the existing native DTO endpoint and local dev asset transport are mocked.
// This is silent synthetic data; never loads external artwork or music.
test('Shizuku cold Workshop never mounts builtin during registry or lazy chunk wait',async({page,baseURL})=>{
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
        if(u.pathname.endsWith('/WorkshopStageRenderer.tsx')){requestedLazy=true;await waitLazy;}
        const response=await route.fetch({url:new URL(u.pathname+u.search,dev).href,headers:{...route.request().headers(),host:new URL(dev).host}});
        return route.fulfill({response});
    });
    try{
        await page.setViewportSize({width:526,height:462});await page.goto(origin+'/rear-lyrics.html');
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
