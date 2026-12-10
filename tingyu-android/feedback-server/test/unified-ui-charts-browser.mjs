import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {renderUnifiedCharts,renderUnifiedVersionBars,unifiedChartStyle} from '../src/unified-ui-charts.mjs';
import {consoleStyle} from '../src/ui-design.mjs';
const series=(id,product,points,extra={})=>({id,product,label:'测试',unit:'ID',timezone:'Asia/Shanghai',points:points.map((value,i)=>({day:'2026-12-0'+(i+1),value,todayPartial:i===3})),...extra});
const response={series:[series('dau','android',[120,null,0,180]),series('newDevices','android',[20,0,4,2]),series('dau','drive',[1,2,3,4]),series('listeningSeconds','android',[3600,7200,null,100],{unit:'秒'})],products:{android:{monthly:[{month:'2026-12',mau:123,newDevices:9}]}}};
const browser=await chromium.launch({headless:true});
try{
for(const [width,scheme] of [[360,'light'],[390,'dark'],[1440,'light'],[1920,'dark']]){
 const page=await browser.newPage({viewport:{width,height:900},colorScheme:scheme});
 await page.setContent('<style>'+consoleStyle+unifiedChartStyle+'</style><main id="charts" style="margin:12px"></main>');
 await page.evaluate(({fn,response})=>{window.renderCharts=eval('('+fn+')');window.renderCharts({root:document.querySelector('#charts'),response})},{fn:renderUnifiedCharts.toString(),response});
 assert.equal(await page.locator('.unified-chart').count(),4);assert.equal(await page.locator('svg[role=img]').count(),3);assert.equal(await page.locator('.chart-key:text-is("合计")').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 const chart=page.locator('.unified-chart').first(),graph=chart.locator('svg');
 await graph.focus();await page.keyboard.press('ArrowLeft');assert.match(await chart.locator('.chart-tooltip').innerText(),/0 台/);
 await page.keyboard.press('ArrowLeft');assert.match(await chart.locator('.chart-tooltip').innerText(),/暂无数据/);
 await chart.locator('.chart-key:text-is("Android")').click();assert.equal(await chart.locator('svg').count(),1);await chart.locator('.chart-key:text-is("Drive")').click();assert.match(await chart.innerText(),/请选择要显示的数据系列/);
 await chart.locator('.chart-key:text-is("Android")').click();const bbox=await chart.locator('svg').boundingBox();await page.mouse.click(bbox.x+bbox.width-20,bbox.y+30);assert.match(await chart.locator('.chart-tooltip').innerText(),/今日截至当前/);
 await page.evaluate(({fn,response})=>{const root=document.querySelector('#charts');root.replaceChildren();window.renderCharts({root,response,compact:true});eval('('+fn+')')({root,rows:[{product:'android',versionName:'1.0',versionCode:1,channel:'stable',devices:20,sharePercent:null}],product:'all'})},{fn:renderUnifiedVersionBars.toString(),response});
 assert.equal(await page.locator('.chart-detail').count(),0);assert.equal(await page.locator('.version-bar-row').count(),1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.close();
 console.log('PASS actual Chromium '+width+' '+scheme+' trend gaps/zero, legend, tooltip, compact, version bars, width');
}
 const page=await browser.newPage();
 await page.setContent('<style>'+unifiedChartStyle+'</style><main></main>');await page.evaluate(({fn,response})=>eval('('+fn+')')({root:document.querySelector('main'),response}),{fn:renderUnifiedCharts.toString(),response:{series:[series('dau','android',[1,null,0,4],{comparableGroup:'same',productAttribution:'product-only',status:'ok'}),series('dau','drive',[2,2,0,6],{comparableGroup:'same',productAttribution:'product-only',status:'ok'})]}});
 assert.equal(await page.locator('.chart-key:text-is("合计")').count(),1);await page.locator('svg').focus();await page.keyboard.press('ArrowLeft');assert.match(await page.locator('.chart-tooltip').innerText(),/合计 0 台/);await page.keyboard.press('ArrowLeft');assert.match(await page.locator('.chart-tooltip').innerText(),/合计 暂无数据/);
 console.log('PASS comparable group only, incomplete contribution not summed');
 await page.evaluate(({fn,response})=>{const root=document.querySelector('main');root.replaceChildren();eval('('+fn+')')({root,response,compact:true})},{fn:renderUnifiedCharts.toString(),response:{series:[series('dau','android',[0,1,2,3]),series('dau','drive',[null,null,null,null]),series('newDevices','drive',[null,null,null,null])]}});
 assert.equal(await page.locator('.unified-chart').count(),1);
 await page.evaluate(({fn,response})=>{const root=document.querySelector('main');root.replaceChildren();eval('('+fn+')')({root,response})},{fn:renderUnifiedCharts.toString(),response:{series:[series('dau','android',[0,1,2,3]),series('dau','drive',[null,null,null,null]),series('newDevices','drive',[null,null,null,null])]}});
 assert.equal(await page.locator('.chart-missing-summary').count(),1);assert.equal(await page.locator('.unified-chart svg').count(),1);
 assert.match(await page.locator('.chart-missing-summary').innerText(),/Drive：每日新增设备/);
 assert.equal(await page.locator('.chart-key:text-is("Drive")').count(),1);assert.match(await page.locator('.chart-tooltip').innerText(),/Drive 暂无数据/);
 console.log('PASS all-null metrics grouped, missing partner remains explicit on aligned chart');
 for (const width of [390,1440,1920,2537]){
   await page.setViewportSize({width,height:900});
   await page.setContent('<style>'+consoleStyle+unifiedChartStyle+'</style><main style="margin:12px;max-width:'+Math.min(width-24,1774)+'px"></main>');
   const points=Array.from({length:90},(_,i)=>({day:new Date(Date.UTC(2026,8,12+i)).toISOString().slice(0,10),value:i,todayPartial:i===89}));
   await page.evaluate(({fn,points})=>eval('('+fn+')')({root:document.querySelector('main'),response:{series:[{id:'dau',label:'daily active',unit:'ID',timezone:'Asia/Shanghai',product:'android',points},{id:'newDevices',label:'daily new',unit:'ID',timezone:'Asia/Shanghai',product:'android',points}]}}),{fn:renderUnifiedCharts.toString(),points});
   const labels=await page.locator('.chart-surface svg').evaluateAll(svgs=>svgs.map(svg=>Array.from(svg.querySelectorAll('[data-axis-date]')).map(t=>{const b=t.getBoundingClientRect();return {day:t.dataset.axisDate,left:b.left,right:b.right,text:t.textContent}}).sort((a,b)=>a.left-b.left)));
   for(const ticks of labels){assert.equal(ticks[0].text,points[0].day);assert.equal(ticks.at(-1).text,points.at(-1).day);for(let i=1;i<ticks.length;i++)assert.ok(ticks[i].left>=ticks[i-1].right+6,JSON.stringify({width,previous:ticks[i-1],current:ticks[i]}))}
   console.log('PASS 90-day x-axis date label geometry '+width);
 }

}finally{await browser.close()}
