const $ = id => document.getElementById(id);
let csrf;
let products = [];
let secretTimer;
const skuLabel = {
    'test-pro-month':'月卡 · 30 天',
    'test-pro-year':'年卡 · 365 天',
    'test-pro-lifetime':'永久卡',
};
const stateText={
    preview:'仅预览', enabled:'测试可发', disabled:'已停用', available:'可兑换', redeemed:'已兑换',
    voided:'已作废', paid:'已付测试', pending:'待付款', refunded:'已退款',
};
const errorLabel = {
    unauthorized:'密钥有误或会话过期，请重新登录。', forbidden:'此角色没有权限，或会话已失效。',
    test_redemption_disabled:'测试兑换尚未开启。', fixture_signature_invalid:'测试事件签名无效，未发卡。',
    unsupported_platform:'来源不属于本地模拟，未发卡。', invalid_sandbox_binding:'测试绑定配置有误。',
    bad_request:'表单字段无效，请检查输入。', rate_limited:'尝试过多，请稍后重试。',
};
function status(message='',error=false) {
    const node=$('status');
    node.textContent=message;
    node.classList.toggle('error',error);
}
async function api(path,data) {
    const mutation=data !== undefined;
    const response=await fetch(path,{
        method:mutation?'POST':'GET',
        headers:mutation?{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{})}:{},
        body:mutation?JSON.stringify(data):undefined,
        cache:'no-store',credentials:'same-origin',
    });
    const result=await response.json();
    if (!response.ok) throw new Error(result.error || 'server_error');
    return result;
}
function challenge() {
    $('dashboard').hidden=true;
    $('logout').hidden=true;
    $('gate').hidden=false;
    csrf=undefined;
    hideSecret();
}
function report(error) {
    const code=error?.message;
    if (code === 'unauthorized') challenge();
    const friendly = errorLabel[code || ''];
    status(friendly ?? '操作未完成（'+ (typeof code === 'string' && /^[a-z0-9_]+$/i.test(code) ? code : '请重试') +'）。',true);
}
function text(tag,value) {
    const el=document.createElement(tag);
    el.textContent=value ?? '—';
    return el;
}
// One row per record; no dynamic markup or HTML interpolation.
function rowsTable(id,headers,rows,take) {
    const target=$(id);
    target.replaceChildren();
    if(!Array.isArray(rows)||!rows.length){target.append(text('p','暂无测试记录。'));return;}
    const t=document.createElement('table'); t.createCaption().textContent='最多 40 条';
    const head=t.createTHead().insertRow();
    headers.forEach(x=>head.append(text('th',x)));
    const body=t.createTBody();
    for(const r of rows.slice(0,40)){
        const tr=body.insertRow();
        take(r).forEach(x=>tr.append(text('td',x)));
    }
    target.append(t);
}
function pre(id,output) {
    const node=$(id);
    node.textContent=JSON.stringify(output,null,2);
    node.hidden=false;
}
function hideSecret() {
    clearTimeout(secretTimer);
    $('codeText').textContent='';
    $('secret').hidden=true;
}
function showSecret(code) {
    if (typeof code !== 'string' || !code) return;
    hideSecret();
    $('codeText').textContent=code;
    $('secret').hidden=false;
    secretTimer=setTimeout(hideSecret,45_000);
}
function parse(form) {return Object.fromEntries(new FormData(form));}
function bind(id,submit) {
    const form=$(id);
    form.addEventListener('submit',async event=>{
        event.preventDefault();
        const button=event.submitter;
        if(button)button.disabled=true;
        try{await submit(parse(form),form); }
        catch(error){ report(error); }
        finally{ if(button)button.disabled=false; }
    });
}
const qaId=part=>'fixture-'+part+'-'+crypto.randomUUID();
const keys=()=>Object.keys(skuLabel);
const funds=c=>Number.isInteger(c)?('¥'+(c/100).toFixed(2)):'—';
function updateEditable() {
    const form=$('catalog').elements;
    const row=products.find(p=>p.sku===form.sku.value);
    if(!row)return;
    for(const key of ['priceCents','sortOrder','state','mappingDraft']) form[key].value=row[key] ?? '';
}
function showProducts() {
    for(const select of document.querySelectorAll('select.sku')) {
        const before=select.value;
        const opts=select.dataset.all?[new Option('全部测试商品','')]:[];
        for(const sku of keys()) opts.push(new Option(skuLabel[sku],sku));
        select.replaceChildren(...opts);
        if([...select.options].some(opt=>opt.value===before))select.value=before;
    }
    rowsTable('products',['方案','金额','状态','修订'],products,p=>[skuLabel[p.sku],funds(p.priceCents),stateText[p.state] ?? p.state,p.revision]);
    updateEditable();
}
async function loadProducts(){products=await api('/api/admin/catalog');showProducts();}
async function loadCards(data=parse($('cardFilter'))){
    const filter=new URLSearchParams(Object.entries(data).filter(([,v])=>v));
    const list=await api('/api/admin/cards?'+filter);
    rowsTable('cards',['记录编号','方案','状态','备注'],list,c=>[c.cardId,skuLabel[c.sku],stateText[c.status] ?? c.status,c.note]);
}
async function loadOrders(){
    const list=await api('/api/admin/orders');
    rowsTable('orders',['测试订单','商品','状态','测试分值'],list,o=>[o.orderId,skuLabel[o.sku],stateText[o.status] ?? o.status,funds(o.amountCents)]);
}
async function loadFlags(){
    const flags=await api('/api/admin/flags');
    for(const name of ['showNew','testRedeem','legacyView']) $('flags').elements[name].checked=flags[name]===true;
}
async function loadAdmin(session){
    if(session.role!=='admin'){challenge();return;}
    csrf=session.csrf;
    $('gate').hidden=true;
    $('dashboard').hidden=false;
    $('logout').hidden=false;
    await Promise.all([loadProducts(),loadCards(),loadOrders(),loadFlags()]);
    status('已进入本地管理台。不会调用生产接口。');
}
bind('login',async ({key},form)=>{
    form.elements.key.value='';
    await loadAdmin(await api('/api/session/login',{role:'admin',key}));
});
$('logout').addEventListener('click',async()=>{
    try{await api('/api/session/logout',{});challenge();status('已退出本地会话。');}catch(e){report(e);}
});
$('catalog').elements.sku.addEventListener('change',updateEditable);
bind('catalog',async body=>{
    const product={...body,priceCents:Number(body.priceCents),sortOrder:Number(body.sortOrder)};
    await api('/api/admin/catalog',product);
    await loadProducts();
    $('catalogStatus').textContent='测试配置已保存并回读。';
});
bind('catalogHistory',async ({sku})=>pre('history',await api('/api/admin/catalog/history?'+new URLSearchParams({sku}))));
bind('restore',async ({sku,revision})=>{
    if (!confirm('回退本地测试配置？恢复为仅展示，不会开放付款。')) return;
    await api('/api/admin/catalog/restore',{sku,revision:Number(revision)});await loadProducts();
    $('catalogStatus').textContent='已回退，当前为仅展示。';
});
bind('issue',async body=>{
    const result=await api('/api/admin/cards',body);
    showSecret(result.card);
    await loadCards();
    status('测试卡已生成。请复制这一次性显示的回执。');
});
$('copySecret').addEventListener('click',async()=>{
    const val=$('codeText').textContent;
    if(!val)return;
    try{await navigator.clipboard.writeText(val);status('测试卡已复制。');}catch{status('未能写入剪贴板，请手动选择复制。',true);}
});
$('clearSecret').addEventListener('click',hideSecret);
bind('cardFilter',loadCards);
bind('voidCard',async ({cardId})=>{
    if (!confirm('作废这张本地测试卡？此操作不会触及生产。')) return;
    await api('/api/admin/cards/void',{cardId});
    await loadCards();status('测试卡已作废。');
});
$('simulate').elements.orderId.value=qaId('order');
$('simulate').elements.eventId.value=qaId('event');
$('simulate').elements.createdAt.value=Date.now();
bind('simulate',async (body,form)=>{
    const {card,...report}=await api('/api/admin/orders/simulate',{...body,amountCents:Number(body.amountCents),createdAt:Number(body.createdAt),invalidSignature:form.elements.invalidSignature.checked});
    pre('orderResult',report);
    showSecret(card);
    await Promise.all([loadOrders(),loadCards()]);
    status('模拟事件已处理，没有实付、真实订单或发货。');
});
async function showHistorical(subject){
    const q=new URLSearchParams({subject});
    const [effective,quote]=await Promise.all([api('/api/admin/entitlement?'+q),api('/api/admin/quote?'+q)]);
    const detail=quote.differenceCents===null?'待人工核对':funds(quote.differenceCents);
    pre('historicalResult',{显示差额:detail,现有效情况:effective,模拟试算:quote});
}
bind('historyLookup',({subject})=>showHistorical(subject));
bind('historySeed',async ({subject,fixture})=>{
    const map={rear:['rear_quality_pro',390],effects:['audio_pro',1290],hifi:['hifi_pro',1690],gift:['rear_quality_pro',null],uncertain:['audio_pro',1290]};
    const [kind, paidCents]=map[fixture];
    await api('/api/admin/history',{id:qaId('heritage'),subject,kind,startsAt:Date.now(),expiresAt:null,paidOrderId:paidCents===null?null:qaId('old-order'),
        paidCents,paid:paidCents!==null,verifiedSameBuyer:fixture!=='uncertain',product:'android',gift:fixture==='gift'});
    await showHistorical(subject);
    status('已添加本地合成历史订单；未触发任何真实升级。');
});
bind('flags',async (_,form)=>{
    const flags=Object.fromEntries(['showNew','testRedeem','legacyView'].map(k=>[k,form.elements[k].checked]));
    await api('/api/admin/flags',flags);await loadFlags();
    status('本机运行开关已保存；停止进程即失效。');
});
$('refreshAudit').addEventListener('click',async()=>{
    try {pre('audit',await api('/api/admin/audit'));} catch(error){report(error);}
});
try{await loadAdmin(await api('/api/session'));}catch(error){if(error.message!=='unauthorized')report(error);}
