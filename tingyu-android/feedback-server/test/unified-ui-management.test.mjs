import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {renderUnifiedManagement as render} from '../src/unified-ui-management.mjs';

const rows=['android','drive'].map(product=>({product,id:product==='drive'?'da-12345678-1234-1234-1234-1234567890ab':'and-draft',title:'<img onerror=alert(1)> '+product,status:'draft',channel:'stable',body:'<script>bad</script>',updatedAt:101}));
function setup(view,product,impl){
  const doc=new JSDOM('<main></main>').window.document,root=doc.querySelector('main'),ctrl=new AbortController(),calls=[],opens=[];
  const proto=doc.defaultView.HTMLDialogElement.prototype;
  proto.showModal=function(){this.open=true};proto.close=function(){this.open=false;this.dispatchEvent(new doc.defaultView.Event('close'))};
  const args={root,product,view,signal:ctrl.signal,openScoped:(...x)=>opens.push(x),api:async(...x)=>{calls.push(x);return impl(...x)}};
  return {doc,root,ctrl,calls,opens,args,button:t=>[...root.querySelectorAll('button')].find(x=>x.textContent===t)};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function list(items=rows){return {items,total:items.length,page:1,pageSize:20,partial:false,products:{android:{status:'ok'},drive:{status:'ok'}}}}
test('both announcement drafts require explicit confirmation; partial write retries failing target only',async()=>{
  let driveAttempts=0;
  const h=setup('announcements','all',async(url,opts)=>{if(!opts.method)return list();if(opts.method==='PATCH'&&!driveAttempts++)throw Error();return {}});
  await render(h.args);
  assert.equal(h.root.querySelectorAll('article input').length,2);assert.equal(h.root.querySelectorAll('img,script').length,0);
  h.root.querySelectorAll('article input').forEach(x=>x.click());
  h.button('核对发布目标').click();assert.equal(h.calls.length,1);
  h.button('取消').click();assert.equal(h.calls.length,1);
  h.button('核对发布目标').click();h.button('确认发布这些公告').click();await tick();
  assert.equal(h.calls.filter(([,o])=>o.method).length,2);assert.match(h.root.textContent,/发布未确认/);assert.match(h.root.textContent,/发布成功/);
  h.button('仅重试未成功的产品').click();h.button('确认发布这些公告').click();await tick();
  assert.deepEqual(h.calls.filter(([,o])=>o.method).map(([p,o])=>[p,o.headers['X-Tingyu-Product'],o.method]),[
    ['/api/admin/announcements/and-draft/publish','android','POST'],['/api/admin/drive/announcements/'+rows[1].id,'drive','PATCH'],['/api/admin/drive/announcements/'+rows[1].id,'drive','PATCH']]);
  assert.ok(h.button('完成'));
});
test('only selected product is displayed and scoped actions retain actual workflow',async()=>{
  const h=setup('pro','drive',async()=>({...list(),items:[{product:'android',title:'unexpected'}, {product:'drive',id:'d',kind:'limited',codeHint:'TY-…',activatedCount:0,status:'active'}]}));
  await render(h.args);assert.doesNotMatch(h.root.textContent,/unexpected/);h.button('Drive · 激活设备与记录').click();
  assert.deepEqual(h.opens,[['drive','devices']]);assert.match(h.calls[0][0],/entitlements\?product=drive/);
});
test('release channels, missing statistics, source failure never rendered as zero; filters encode actual epoch/page',async()=>{
  const h=setup('releases','all',async()=>({...list([]),total:61,partial:true,products:{android:{status:'ok',channels:{stable:{versionCode:22,versionName:'1.0'}}},drive:{status:'unavailable'}}}));
  await render(h.args);assert.match(h.root.textContent,/部分数据不可用：听屿 Drive/);assert.match(h.root.textContent,/1.0 \(22\)/);
  h.button('下一页').click();await tick();assert.match(h.calls.at(-1)[0],/page=2/);
  h.root.querySelector('[name=from]').value='2026-12-01';h.root.querySelector('[name=channel]').value='private_beta';
  h.root.querySelector('form.filter-grid').requestSubmit();await tick();const u=new URL(h.calls.at(-1)[0],'http://local');
  assert.equal(u.searchParams.get('page'),'1');assert.equal(u.searchParams.get('channel'),'private_beta');assert.equal(+u.searchParams.get('from'),Date.parse('2026-12-01T00:00:00+08:00'));
});
test('late reads ignored after newer filter or product route',async()=>{
  const resolving=[];const h=setup('announcements','all',()=>new Promise(done=>resolving.push(done)));
  const first=render(h.args);h.root.querySelector('[name=q]').value='search';h.root.querySelector('form.filter-grid').requestSubmit();assert.equal(h.calls[0][1].signal.aborted,true);
  resolving[1](list([{...rows[0],title:'new-result'}]));await tick();resolving[0](list([{...rows[0],title:'old-result'}]));await first;
  assert.match(h.root.textContent,/new-result/);assert.doesNotMatch(h.root.textContent,/old-result/);
  h.root.querySelector('form.filter-grid').requestSubmit();h.ctrl.abort();resolving[2](list([{...rows[0],title:'after-route'}]));await tick();assert.doesNotMatch(h.root.textContent,/after-route/);
});

test('unknown publish receipt does not repeat an already committed announcement; edited draft is not published',async()=>{
 let attempted=0,committed=false;
 const h=setup('announcements','all',async(url,opts)=>{
   if(!opts.method){const q=new URL(url,'https://local').searchParams.get('q');return list(q===rows[1].id&&committed?[{...rows[1],status:'published'}]:q===rows[0].id?[{...rows[0],updatedAt:102}]:rows);}
   attempted++;committed=true;throw Error('receipt lost');
 });
 await render(h.args);
 h.root.querySelectorAll('article input').forEach(x=>x.click());
 h.button('核对发布目标').click();h.button('确认发布这些公告').click();await tick();
 assert.equal(attempted,1);assert.match(h.root.textContent,/草稿已变化/);
 h.button('仅重试未成功的产品').click();h.button('确认发布这些公告').click();await tick();
 assert.equal(attempted,1);assert.match(h.root.textContent,/未重复操作/);
});
