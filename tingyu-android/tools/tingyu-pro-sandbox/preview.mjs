// Local-only consumer of the guarded sandbox routes. No auth or test secrets are persisted here.
const $ = id => document.getElementById(id);
const identity = Object.freeze({subject:'fixture-listener',deviceId:'fixture-device'});
const labels = new Map([[30,'月卡'],[365,'年卡'],[null,'永久卡']]);
const offer = '高级音效、Hi-Fi 高级输出、背屏画质、智能舞台、节奏联动、随机池＋、高级调节、预设及本地舞台导演。设备还需支持对应能力。';
const esc = new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY',minimumFractionDigits:2,maximumFractionDigits:2});
const date = new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short'});
let csrf, products=[], selectedDuration=null, busy=false, pendingUnbind=false;
const showText = (id,text) => { $(id).textContent=text; };
const money = value => Number.isSafeInteger(value) && value>=0 ? esc.format(value/100) : '待核验';
const when = value => Number.isSafeInteger(value) && value>0 && value<8.64e15 ? date.format(value) : '期限待核对';
const messages = {
  'already_permanent':'已有永久权益，无需重复兑换；测试卡没有被消耗。',
  'invalid_card':'测试卡密不正确或不存在。', 'card_unavailable':'这张测试卡已使用或已作废。', 'card_used':'这张测试卡已经使用。',
  'invalid_recovery':'恢复码不正确、已使用或已过期。', 'recovery_invalid':'恢复码不正确、已使用或已过期。',
  'unauthorized':'本地沙箱会话未验证或已过期。','forbidden':'当前会话不能执行这个操作。',
  'not_bound':'当前测试设备没有绑定。', 'TEST_ONLY':'不能把真实卡密提交给沙箱。',
  'test_redemption_disabled':'管理员已经暂停测试兑换，请刷新状态。',
  'card_already_redeemed':'这张测试卡已经兑换。','detach_previous_device':'此夹具已绑定另一台测试设备。',
  'recovery_unavailable':'测试恢复码不正确、已使用或已过期。','no_active_entitlement':'没有有效的测试权益可以恢复。',
  'sandbox_card_required':'只能提交正确格式的沙箱测试卡。','sandbox_recovery_required':'只能提交正确格式的沙箱恢复码。',
  'network':'未连上本地测试服务，请检查沙箱是否正在运行。'
};
function status(text,error=false){
  showText('status',text);
  $('status').dataset.tone=error?'error':'info';
}
function showRecovery(code=''){
  showText('issued-value',code); $('issued-code').hidden=!code;
}
function guest(){
  csrf=undefined;
  mutation=undefined;
  showRecovery();
  $('card').value='';
  $('recovery').value='';
  $('sign-in').hidden=false; $('experience').hidden=true; $('logout').hidden=true;
}
function tester(token){
  csrf=token;
  $('sign-in').hidden=true; $('experience').hidden=false; $('logout').hidden=false;
}
function csrfHeaders(){return csrf?{'X-CSRF-Token':csrf}:{};}
async function api(path,body){
  if (!/^\/api\/(?:test|session)(?:\/|$)/.test(path)) throw Error('invalid_path');
  let response;
  try{
    response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',redirect:'error',
      headers:body===undefined?{}:{'Content-Type':'application/json',...csrfHeaders()},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
  }catch{throw Error('network');}
  const result=await response.json().catch(()=>null);
  if(response.status===401) guest();
  if(!response.ok||result===null) throw Error(result?.error??(response.status===401?'unauthorized':'unexpected'));
  return result;
}
function id(){
  return 'fixture-'+crypto.randomUUID();
}
let mutation;
function testRequest(operation, data){
  // Preserve the request ID for a retry after a network interruption on the same screen.
  const fingerprint=operation==='unbind'?identity.deviceId:(data.card??data.code);
  if(!mutation || mutation.operation!==operation || mutation.fingerprint!==fingerprint){
    mutation={operation,fingerprint,requestId:id()};
  }
  const request=api('/api/test/'+operation,{...data,requestId:mutation.requestId});
  return request.then(result=>{mutation=undefined; return result;},err=>{
    if(err.message!=='network')mutation=undefined;
    throw err;
  });
}
function line(parent,title,detail){
  const item=document.createElement('li');
  const b=document.createElement('strong'); b.textContent=title;
  const info=document.createElement('div'); info.className='muted'; info.textContent=detail;
  item.append(b,info); parent.append(item);
}
function renderPlans(result){
  products=Array.isArray(result)?result.filter(r=>labels.has(r.durationDays) && (r.state==='enabled'||r.state==='preview')):[];
  // Paused products remain unselectable. The initial selection prefers the permanent plan.
  if(!products.some(p=>p.durationDays===selectedDuration))selectedDuration=products[0]?.durationDays??null;
  const fieldset=$('plans'), legend=fieldset.querySelector('legend');
  fieldset.replaceChildren(legend);
  for(const product of products){
    const plan=document.createElement('label'); plan.className='plan';
    const input=document.createElement('input'); input.type='radio'; input.name='test-plan'; input.value=String(product.sku);
    input.checked=product.durationDays===selectedDuration;
    input.addEventListener('change',()=>{selectedDuration=product.durationDays;renderPlanDetail();});
    const container=document.createElement('span');
    const amount=document.createElement('strong'); amount.textContent=money(product.priceCents);
    const term=document.createElement('small'); term.textContent=labels.get(product.durationDays);
    container.append(term,amount);
    plan.append(input,container); fieldset.append(plan);
  }
  renderPlanDetail();
}
function renderPlanDetail(){
  const plan=products.find(p=>p.durationDays===selectedDuration);
  showText('plan-detail',plan?(labels.get(plan.durationDays)+(plan.durationDays?' · '+plan.durationDays+' 天':' · 一次购买长期有效')+'。'+offer):'暂无可预览的测试方案。');
}
const capabilityNames = {
  audio_pro:'高级音效', hifi_pro:'Hi-Fi 高级输出', rear_quality_pro:'背屏画质',
  smart_stage:'智能舞台', stage_rhythm:'节奏联动', random_pool_plus:'随机池＋',
  stage_tuning:'高级调节', stage_presets:'预设', stage_director:'本地舞台导演'
};
function renderEntitlement(result){
  const states={permanent:'永久',active:'有效至 '+when(result.expiresAt),partial:'持有部分历史权益',expired:'已到期',none:'未开通'};
  showText('membership',states[result.status]??'状态不可用');
  showText('summary',result.status==='partial'?'你已经拥有的旧功能会继续按原规则生效。':'权益期限与舞台资源包的下载状态相互独立。');
  const cap=$('capabilities'); cap.replaceChildren();
  for(const entry of Array.isArray(result.capabilities)?result.capabilities:[]){
    line(cap,capabilityNames[entry.id]??'历史功能 · '+String(entry.id).slice(0,48),entry.permanent?'永久':when(entry.expiresAt));
  }
  if(!cap.children.length)line(cap,'当前没有有效的测试 Pro 功能','这不会修改正式应用里的任何已有权益。');
  const src=$('sources'); src.replaceChildren();
  for(const entry of Array.isArray(result.sources)?result.sources:[]){
    const raw=entry.type??entry.sourceType??entry.kind??entry.source??'';
    const type={unified_pro:'听屿 Pro 测试卡',legacy_full_pro:'历史组合卡夹具',legacy_stage_pro:'舞台历史测试夹具（不计入补差）',
      legacy_audio_pro:'历史音效 Pro 夹具',legacy_hifi_pro:'历史 Hi-Fi Pro 夹具',
      legacy_rear_quality_pro:'历史背屏画质夹具'}[raw] ?? '沙箱授权来源';
    const subtitle=entry.revoked||entry.revokedAt?'已撤销':entry.permanent?'永久':entry.expiresAt?when(entry.expiresAt):'时间待核对';
    line(src,type,subtitle);
  }
}
function renderQuote(result){
  const amount=money(result.differenceCents);
  const text={
    eligible:'已核验实付 '+money(result.eligiblePaidCents)+'，符合免费升级条件（仅试算）。',
    partial:'已核验实付 '+money(result.eligiblePaidCents)+'，试算需补 '+amount+'。',
    manual_review:'来源记录不齐全，待人工核对；暂不自动计算。',
    already_permanent:'已持有永久权益，不需要补差。'
  };
  showText('quote',text[result.status]??'当前无法核验试算。');
}
async function refresh(){
  const suffix='?subject='+encodeURIComponent(identity.subject);
  const results=await Promise.all([api('/api/test/catalog'),api('/api/test/entitlement'+suffix),api('/api/test/quote'+suffix),api('/api/test/flags')]);
  renderPlans(results[0]); renderEntitlement(results[1]); renderQuote(results[2]);
  const flags=results[3];
  $('offer-panel').hidden=flags.legacyView===true||flags.showNew!==true;
  $('redemption-off').hidden=flags.testRedeem===true;
  $('redemption-tools').hidden=flags.testRedeem!==true;
}
async function act(callback){
  if(busy)return;
  busy=true;
  for(const btn of document.querySelectorAll('button'))btn.disabled=true;
  try{await callback();}
  catch(err){
    status(messages[err.message]??'沙箱拒绝了这次操作。请核对状态或刷新后重试。',true);
  } finally {
    busy=false;
    for(const btn of document.querySelectorAll('button'))btn.disabled=false;
  }
}
$('sign-in-form').addEventListener('submit',event=>{
  event.preventDefault();
  const field=$('tester-key');
  void act(async()=>{
    const key=field.value;field.value='';
    const result=await api('/api/session/login',{role:'tester',key});
    if(result?.role!=='tester'||!result.csrf)throw Error('forbidden');
    tester(result.csrf);
    await refresh(); status('已进入本地测试预览。');
  });
});
$('logout').addEventListener('click',()=>void act(async()=>{
  await api('/api/session/logout',{});
  mutation=undefined;
  guest(); status('已退出沙箱。');
}));
$('refresh').addEventListener('click',()=>void act(async()=>{
  await refresh(); status('沙箱状态已刷新。');
}));
$('redeem-form').addEventListener('submit',event=>{
  event.preventDefault();
  const field=$('card');
  void act(async()=>{
    const card=field.value.trim();
    if(!card.startsWith('TYP-SBX-'))throw Error('TEST_ONLY');
    await testRequest('redeem',{...identity,card});
    field.value='';
    await refresh(); status('测试卡已兑换。正式账号没有变化。');
  });
});
$('unbind').addEventListener('click',()=>{
  if(!pendingUnbind){
    pendingUnbind=true; showText('unbind','确认解绑测试设备');
    setTimeout(()=>{pendingUnbind=false;showText('unbind','解绑测试设备');},6000);
    return;
  }
  pendingUnbind=false;showText('unbind','解绑测试设备');
  void act(async()=>{
    const result=await testRequest('unbind',identity);
    showRecovery(typeof result.recoveryCode==='string'?result.recoveryCode:'');
    await refresh(); status('已解绑测试设备。请妥善保存本次显示的恢复码。');
  });
});
$('copy-code').addEventListener('click',()=>void act(async()=>{
  if ($('issued-code').hidden)return;
  try{await navigator.clipboard.writeText($('issued-value').textContent);status('测试恢复码已复制。');}
  catch{status('剪贴板不可用，请手动选择并复制。',true);}
}));
$('recover-form').addEventListener('submit',event=>{
  event.preventDefault();
  const field=$('recovery');
  void act(async()=>{
    const code=field.value.trim();
    if(!code.startsWith('TYR-SBX-'))throw Error('TEST_ONLY');
    await testRequest('recover',{code,deviceId:identity.deviceId});
    field.value=''; showRecovery();
    await refresh(); status('沙箱授权已恢复。');
  });
});
try{
  const session=await api('/api/session');
  if(session?.role==='tester'&&session.csrf){tester(session.csrf);await refresh();}
  else guest();
}catch(err){
  guest();
  if(!['unauthorized','no_session'].includes(err.message))status(messages[err.message]??'请验证测试人员身份。',true);
}
