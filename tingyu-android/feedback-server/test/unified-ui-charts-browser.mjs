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
 assert.equal(await page.locator('.unified-chart').count(),5);assert.equal(await page.locator('svg[role=img]').count(),4);assert.equal(await page.locator('.chart-key:text-is("合计")').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 const chart=page.locator('.unified-chart').first(),graph=chart.locator('svg');
 await graph.focus();await page.keyboard.press('ArrowLeft');assert.match(await chart.locator('.chart-tooltip').innerText(),/0 台/);
 await page.keyboard.press('ArrowLeft');assert.match(await chart.locator('.chart-tooltip').innerText(),/暂无数据/);
 await chart.locator('.chart-key').click();assert.match(await chart.innerText(),/请选择要显示的数据系列/);
 await chart.locator('.chart-key').click();const bbox=await chart.locator('svg').boundingBox();await page.mouse.click(bbox.x+bbox.width-20,bbox.y+30);assert.match(await chart.locator('.chart-tooltip').innerText(),/今日截至当前/);
 await page.evaluate(({fn,response})=>{const root=document.querySelector('#charts');root.replaceChildren();window.renderCharts({root,response,compact:true});eval('('+fn+')')({root,rows:[{product:'android',versionName:'1.0',versionCode:1,channel:'stable',devices:20,sharePercent:null}],product:'all'})},{fn:renderUnifiedVersionBars.toString(),response});
 assert.equal(await page.locator('.chart-detail').count(),0);assert.equal(await page.locator('.version-bar-row').count(),1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.close();
 console.log('PASS actual Chromium '+width+' '+scheme+' trend gaps/zero, legend, tooltip, compact, version bars, width');
}
 const page=await browser.newPage();
 await page.setContent('<style>'+unifiedChartStyle+'</style><main></main>');await page.evaluate(({fn,response})=>eval('('+fn+')')({root:document.querySelector('main'),response}),{fn:renderUnifiedCharts.toString(),response:{series:[series('dau','android',[1,null,0,4],{comparableGroup:'same'}),series('dau','drive',[2,2,0,6],{comparableGroup:'same'})]}});
 assert.equal(await page.locator('.chart-key:text-is("合计")').count(),1);await page.locator('svg').focus();await page.keyboard.press('ArrowLeft');assert.match(await page.locator('.chart-tooltip').innerText(),/合计 0 台/);await page.keyboard.press('ArrowLeft');assert.match(await page.locator('.chart-tooltip').innerText(),/合计 暂无数据/);
 console.log('PASS comparable group only, incomplete contribution not summed');
 await page.evaluate(({fn,response})=>{const root=document.querySelector('main');root.replaceChildren();eval('('+fn+')')({root,response,compact:true})},{fn:renderUnifiedCharts.toString(),response:{series:[series('dau','android',[0,1,2,3]),series('dau','drive',[null,null,null,null]),series('newDevices','drive',[null,null,null,null])]}});
 assert.equal(await page.locator('.unified-chart').count(),1);
 await page.evaluate(({fn,response})=>{const root=document.querySelector('main');root.replaceChildren();eval('('+fn+')')({root,response})},{fn:renderUnifiedCharts.toString(),response:{series:[series('dau','android',[0,1,2,3]),series('dau','drive',[null,null,null,null]),series('newDevices','drive',[null,null,null,null])]}});
 assert.equal(await page.locator('.chart-missing-summary').count(),1);assert.equal(await page.locator('.unified-chart svg').count(),1);
 assert.match(await page.locator('.chart-missing-summary').innerText(),/Drive：每日活跃设备、每日新增设备/);
 console.log('PASS all-null metrics grouped, overview only renders available trends');
}finally{await browser.close()}
