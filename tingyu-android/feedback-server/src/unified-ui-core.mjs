// The two product services remain independent. This controller owns only browser presentation.
export function createUnifiedController({session, navigate, message, renderSupport, renderManagement, driveRenderer}) {
  const get = id => document.getElementById(id);
  const titles = {android:'听屿 Android', drive:'听屿 Drive', all:'全部产品'};
  const uniqueAndroid = new Set(['community','ai','health','security','settings','audit','policy','nodes','issues']);
  const management = new Set(['releases','announcements','pro','publish','policy','nodes','audit','beta','licenses','devices']);
  const support = new Set(['feedback','logs','issues']);
  const dashboard = new Set(['overview','operations','analytics']);
  let product = 'all', route = null, controller = null, activeRoot = null;
  const access = Boolean(session.driveAccess);
  try {
    const saved = sessionStorage.getItem('ty_console_product');
    if (access && ['all','android','drive'].includes(saved)) product = saved;
  } catch {}
  if (!access) product = 'android';
  function el(tag, text, parent, cls) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    if (parent) parent.append(n);
    return n;
  }
  function button(text, parent, fn, cls='btn-secondary') {
    const n = el('button', text, parent, cls);
    n.type = 'button';
    n.onclick = fn;
    return n;
  }
  function setSelection() {
    for (const b of document.querySelectorAll('[data-console-product]')) {
      b.hidden = !access && b.dataset.consoleProduct !== 'android';
      b.setAttribute('aria-pressed', String(b.dataset.consoleProduct === product));
      b.disabled = !access;
    }
    get('console-product').setAttribute('aria-label','管理产品：'+titles[product]);
  }
  function updateScope(next) {
    if (!access || !titles[next] || next === product) return;
    product = next;
    try { sessionStorage.setItem('ty_console_product', product); } catch {}
    setSelection();
    navigate(route?.returnView || route?.view || 'overview');
  }
  for (const b of document.querySelectorAll('[data-console-product]')) {
    b.onclick = () => updateScope(b.dataset.consoleProduct);
  }
  setSelection();

  function cancel() {
    controller?.abort();
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    if (activeRoot) activeRoot.remove();
    activeRoot = null;
  }
  function openScoped(target, view) {
    if (!['android','drive'].includes(target) || (target==='drive' && !access) || (product!=='all' && product!==target)) return;
    // The global selection remains all if the operator is working across products.
    navigate(view, {scoped:target,returnView:route?.view||view});
  }
  function plan(view, scoped, returnView) {
    cancel();
    controller = new AbortController();
    if (!access) scoped = 'android';
    const target = scoped === 'android' || (scoped === 'drive' && access) ? scoped : null;
    // Single-product sessions preserve their entire original console without expanding access.
    const mode = !access || target==='android' ? 'legacy' : target==='drive' ? 'drive-scoped' : 'unified';
    route = {view, target, mode, returnView:returnView||view};
    const box = get('scoped-operation-banner');
    box.replaceChildren();
    box.hidden = !access || !target;
    if (!box.hidden) {
      const n = el('div', undefined, box);
      el('strong', '操作目标：'+titles[target], n);
      el('p', '仅对该产品生效；全局筛选仍为「'+titles[product]+'」。', n, 'muted');
      if(['releases','publish'].includes(view))el('p','可登记候选、上传草稿、审核和管理下载；最终发布使用本机验签 CLI（apksigner + aapt2）。',n,'muted');
      button('返回统一列表', box, () => navigate(route.returnView));
    }
    // In legacy mode, all existing Android sections and their actual controls are retained.
    return mode;
  }
  function initApi(routeSignal) {
    return async function api(path, opts={}) {
      if (routeSignal.aborted || opts.signal?.aborted) throw new DOMException('页面已切换','AbortError');
      const url = String(path).startsWith('/api/admin/') ? String(path) : '/api/admin/'+path;
      if (!url.startsWith('/api/admin/') || /[\\\r\n]/.test(url)) throw Error('请求路径无效');
      const normalized = new URL(url, location.origin);
      if (normalized.origin !== location.origin || !normalized.pathname.startsWith('/api/admin/')) throw Error('请求路径无效');
      const req = new AbortController();
      const stop = () => req.abort();
      routeSignal.addEventListener('abort',stop,{once:true});
      opts.signal?.addEventListener('abort',stop,{once:true});
      const timer = setTimeout(stop, Number(opts.timeoutMs || 20000));
      const { signal, timeoutMs, ...options } = opts;
      const headers = new Headers(options.headers || {});
      if (typeof options.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type','application/json');
      const method = (options.method || 'GET').toUpperCase();
      if (!['GET','HEAD'].includes(method)) {
        // Explicit product binding must not depend on the global filter, which may still be all.
        const target = normalized.pathname.startsWith('/api/admin/drive/') ? 'drive' : 'android';
        if (normalized.pathname.startsWith('/api/admin/unified/')) throw Error('统一读接口不支持操作，请选择明确产品');
        if (headers.has('X-Tingyu-Product') && headers.get('X-Tingyu-Product')!==target) throw Error('操作产品不一致');
        headers.set('X-Tingyu-Product',target);
      }
      try {
        const r = await fetch(normalized.pathname+normalized.search, {
          ...options, method, headers, signal:req.signal, credentials:'same-origin', cache:'no-store'
        });
        if (!r.ok) {
          const e=Error(r.status===401 ? '登录已过期，请重新登录' : '请求失败（HTTP '+r.status+'）');
          e.status=r.status;throw e;
        }
        return r.status===204?{}:await r.json();
      } finally {
        clearTimeout(timer);
        routeSignal.removeEventListener('abort',stop);
        opts.signal?.removeEventListener('abort',stop);
      }
    };
  }
  const format = (value, unit) => {
    if (value===null || value===undefined || !Number.isFinite(Number(value))) return '暂无数据';
    const n=Number(value);
    return n.toLocaleString('zh-CN',{maximumFractionDigits:1}) + (unit&&unit!=='count'?' '+unit:'');
  };
  function statusNotice(root,response) {
    if (!response.partial) return;
    const box = el('section',undefined,root,'card unified-notice');
    el('strong','当前仅显示部分产品数据',box);
    for (const p of ['android','drive']) {
      const s=response.products?.[p];
      if (s && !['ok','available','ready'].includes(s.status)) {
        el('p',titles[p]+' · '+(s.status==='unsupported'?'暂未接入':s.status==='partial'?'部分指标不可用':'数据暂不可用'),box,'muted');
      }
    }
  }
  function productTag(p,parent) {
    return el('span',titles[p]||p,parent,'badge product-badge product-'+p);
  }
  function section(root,title,note='') {
    const box=el('section',undefined,root,'card');
    el('h2',title,box);
    if(note) el('p',note,box,'muted');
    return box;
  }
  const metricState = {available:'',partial:'部分数据',incomparable:'口径不同，不合计',unavailable:'暂无数据',unsupported:'暂未接入'};
  function metrics(root,response) {
    statusNotice(root,response);
    const board = section(root,'运营概览','仅汇总同口径指标。产品内独立设备数不等于跨产品去重人数。');
    const grid=el('div',undefined,board,'kpi-grid unified-kpis');
    for (const m of response.metrics||[]) {
      const c=el('article',undefined,grid,'kpi-card');
      el('span',m.label,c,'muted');
      el('strong',m.status==='incomparable'?'不合计':format(m.value,m.unit),c,
        m.value==null?'unavailable':'');
      if (metricState[m.status]) el('span',metricState[m.status],c,'badge badge-warn');
      if (m.note) el('p',m.note,c,'muted');
      const detail=el('div',undefined,c,'unified-contributions');
      for (const p of ['android','drive']) {
        const part=m.contributions?.[p];
        if (!part || (product!=='all' && p!==product)) continue;
        const row=el('div',undefined,detail,'unified-contribution');
        productTag(p,row);
        el('span',part.value==null?(metricState[part.status]||'暂无数据'):format(part.value,m.unit),row);
        if(part.note)el('small',part.note,row,'muted');
      }
    }
    if (!(response.metrics||[]).length) el('p','本次没有可展示的指标。',board,'muted');
    const compare=section(root,'产品运营对比','各产品保留原生统计口径、版本和服务状态。');
    const list=el('div',undefined,compare,'unified-product-grid');
    for(const p of ['android','drive']){
      if(product!=='all' && p!==product)continue;
      const info=response.products?.[p];
      if(!info)continue;
      const c=el('article',undefined,list,'unified-product-card');
      productTag(p,c);
      const ok=['ok','available','ready'].includes(info.status);
      el('span',ok?'数据已返回':'暂不可用',c,'badge '+(ok?'badge-ok':'badge-warn'));
      if(info.generatedAt)el('p','数据时间：'+new Date(info.generatedAt).toLocaleString('zh-CN'),c,'muted');
      const versions=info.versions;
      if(versions && typeof versions==='object') {
        el('p','最新正式版 · '+(versions.latestStableVersionName||'暂无记录'),c);
        el('p','最新正式版使用率 · '+format(versions.latestStableSharePercent,'%'),c);
        if(versions.note)el('p',versions.note,c,'muted');
      }
      button('查看'+titles[p]+'详细统计',c,()=>openScoped(p,p==='android'?'operations':'overview'));
    }
  }
  function analytics(root,response) {
    statusNotice(root,response);
    const box=section(root,'版本分析','两个产品的版本号、观测设备与最新正式版采用率分别计算，不合并版本序列。');
    for(const p of ['android','drive']){
      if(product!=='all'&&product!==p)continue;
      const info=response.products?.[p];
      if(!info)continue;
      const card=section(box,titles[p],info.versions?.note||'尚无独立版本观测口径');
      productTag(p,card);
      const version=info.versions||{};
      const grid=el('div',undefined,card,'kpi-grid unified-kpis');
      for(const [label,value] of [['最新正式版',version.latestStableVersionName||'暂无记录'],['最新正式版使用率',format(version.latestStableSharePercent,'%')]]){
        const c=el('article',undefined,grid,'kpi-card');el('span',label,c,'muted');el('strong',value,c,value.startsWith('暂无')?'unavailable':'');
      }
      const rows=Array.isArray(version.versionDistribution)?version.versionDistribution:[];
      if(!rows.length)el('p','暂无可用版本分布；不将未统计设备视为零。',card,'muted');
      else {
        const wrap=el('div',undefined,card,'table-scroll');
        const table=el('table',undefined,wrap,'data-table');
        const headers=['版本','渠道','观测设备','近20分钟活跃','占比'];
        const heading=el('tr',undefined,el('thead',undefined,table));for(const h of headers)el('th',h,heading);
        const body=el('tbody',undefined,table);
        for(const row of rows){
          const tr=el('tr',undefined,body);
          const vals=[row.versionName||'暂无记录',row.channelLabel||row.channel||'暂无记录',format(row.devices),format(row.activeRecent),format(row.sharePercent,'%')];
          vals.forEach((v,i)=>{el('td',v,tr).dataset.label=headers[i];});
        }
      }
      button('管理'+titles[p]+'版本',card,()=>openScoped(p,'releases'));
    }
  }
  function trendCharts(root,response) {
    statusNotice(root,response);
    const series=Array.isArray(response.series)?response.series:[];
    if (!series.length) el('p','该时间范围暂无可展示趋势。',root,'muted');
    // Group only series with identically stated metric/units/timezone. Distinct
    // IDs and timezones keep unlike definitions on separate charts.
    const groups=new Map();
    for(const s of series){
      if(!Array.isArray(s.points))continue;
      const k=JSON.stringify([s.id,s.label,s.unit,s.timezone]);
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(s);
    }
    for(const list of groups.values()){
      const first=list[0];
      const box=section(root,first.label, (first.timezone||'时间口径未声明')+' · '+(first.unit||'原始单位'));
      const legend=el('div',undefined,box,'unified-legend');
      for(const s of list) productTag(s.product,legend);
      const days=[...new Set(list.flatMap(s=>s.points.map(x=>x.day)))].filter(Boolean).sort();
      if(!days.length){el('p','暂无趋势记录',box,'muted');continue;}
      let top=0;
      for(const s of list)for(const v of s.points)if(v.value!=null&&Number.isFinite(Number(v.value)))top=Math.max(top,Number(v.value));
      const graph=el('div',undefined,box,'unified-plot');
      graph.setAttribute('aria-label',first.label+'按日趋势图');
      const values = list.map(s=>new Map(s.points.map(x=>[x.day,x.value])));
      for(const day of days) {
        const slot=el('div',undefined,graph,'unified-plot-slot');
        for(let i=0;i<list.length;i++){
          const s=list[i],value=values[i].get(day),valid=value!=null&&Number.isFinite(Number(value));
          const bar=el('div',undefined,slot,'unified-bar product-'+s.product+(valid?'':' missing'));
          bar.style.height=valid ? Math.max(Number(value)>0?2:0,100*Number(value)/Math.max(1,top))+'%' : '100%';
          bar.title=day+' · '+titles[s.product]+' · '+(valid?format(value,s.unit):'暂无数据');
        }
      }
      const ends=el('div',undefined,box,'unified-plot-ends muted');el('span',days[0],ends);el('span',days[days.length-1],ends);
      const details=el('details',undefined,box);
      el('summary','查看每日数值',details);
      const wrap=el('div',undefined,details,'table-scroll');
      const table=el('table',undefined,wrap,'data-table');
      const tr=el('tr',undefined,el('thead',undefined,table));
      el('th','日期',tr);
      for(const s of list)el('th',titles[s.product],tr);
      const tbody=el('tbody',undefined,table);
      for(const day of days){
        const r=el('tr',undefined,tbody);el('td',day,r).dataset.label='日期';
        for(let i=0;i<list.length;i++)el('td',format(values[i].get(day),first.unit),r).dataset.label=titles[list[i].product];
      }
    }
    const monthly=response.products?.android?.monthly;
    if(Array.isArray(monthly)&&monthly.length){
      const card=section(root,'听屿 Android · 月度观测','源站提供的独立安装 ID 月活与新增记录；Drive 暂无可比月活，日活不能相加。');
      const wrap=el('div',undefined,card,'table-scroll'),table=el('table',undefined,wrap,'data-table');
      const headers=['月份','月活跃观测设备','新增观测设备'];
      const h=el('tr',undefined,el('thead',undefined,table));for(const n of headers)el('th',n,h);
      const body=el('tbody',undefined,table);
      for(const m of monthly){const tr=el('tr',undefined,body);[m.month,format(m.mau),format(m.newDevices)].forEach((v,i)=>{el('td',v,tr).dataset.label=headers[i];});}
    }
  }
  let range='7d' ,since='',until='';
  const cache=new Map(); // short-lived operational summaries only, never feedback, credentials or mutations.
  async function getStats(ctx,module,query,force=false) {
    const key=module+'?'+query;
    const old=cache.get(key);
    if (!force && old && Date.now()-old.at<15000) return old.data;
    const data=await ctx.api('unified/'+key);
    if (!ctx.signal.aborted && !data.partial) {
      if(cache.size>=12)cache.delete(cache.keys().next().value);
      cache.set(key,{at:Date.now(),data});
    }
    return data;
  }
  async function renderDashboard(ctx,force=false) {
    const root=ctx.root;
    const controls=section(root,'统计时间范围');
    const toolbar=el('div',undefined,controls,'action-row unified-range');
    const display=el('div',undefined,root,'view-pane');
    let sub=null,seq=0;
    const query=()=>new URLSearchParams({product:ctx.product,range,...(range==='custom'?{since,until}:{})});
    let applyCustom=null;
    const select=el('select',undefined,toolbar);
    select.setAttribute('aria-label','统计时间范围');
    for(const [id,label] of [['today','今日'],['7d','近 7 天'],['30d','近 30 天'],['custom','自定义']])el('option',label,select).value=id;
    select.value=range;
    applyCustom=el('div',undefined,controls,'action-row unified-range');
    const d1=el('input',undefined,applyCustom),d2=el('input',undefined,applyCustom);d1.type=d2.type='date';
    d1.setAttribute('aria-label','开始日期');d2.setAttribute('aria-label','结束日期');d1.value=since;d2.value=until;
    applyCustom.hidden=range!=='custom';
    async function load(fresh=false) {
      sub?.abort(); sub=new AbortController();
      const number=++seq,signal=sub.signal;
      const abort=()=>sub?.abort();ctx.signal.addEventListener('abort',abort,{once:true});
      const scoped={...ctx,signal,api:(path,opt={})=>ctx.api(path,{...opt,signal})};
      const q=query();
      display.replaceChildren();el('p','正在读取统计…',display,'muted');
      try {
        if(ctx.view==='overview' || ctx.view==='analytics') {
          const result=await getStats(scoped,'overview',q,fresh);
          if (signal.aborted||ctx.signal.aborted||number!==seq)return;
          display.replaceChildren();if(ctx.view==='analytics')analytics(display,result);else metrics(display,result);
        } else {
          const result=await getStats(scoped,'trends',q,fresh);
          if (signal.aborted||ctx.signal.aborted||number!==seq)return;
          display.replaceChildren();trendCharts(display,result);
        }
      } catch(e){
        if(signal.aborted||ctx.signal.aborted||number!==seq)return;
        display.replaceChildren();el('p',e.message||'统计请求失败',display,'muted');
        button('重试',display,()=>load(true));
      } finally{ctx.signal.removeEventListener('abort',abort);}
    }
    select.onchange=()=>{range=select.value;applyCustom.hidden=range!=='custom';if(range!=='custom')void load();};
    button('应用日期',applyCustom,()=>{if(!d1.value||!d2.value||d1.value>d2.value||Date.parse(d2.value)-Date.parse(d1.value)>89*86400000){message('请选择有效开始/结束日期（最长90天）','error');return;}since=d1.value;until=d2.value;void load();},'btn-primary');
    if(range==='custom'&&(!since||!until)){el('p','请选择开始日期和结束日期。',display,'muted');return;}
    await load(force);
  }
  const driveView={overview:'overview',operations:'overview',analytics:'overview',feedback:'feedback',logs:'feedback',releases:'releases',publish:'releases',policy:'releases',nodes:'releases',announcements:'announcements',pro:'licenses',licenses:'licenses',devices:'devices',beta:'grants',grants:'grants'};
  function scopedEntries(ctx){
    const card=section(ctx.root,'产品专属功能','以下功能由明确的产品服务提供，不会混用数据或权益。');
    if((ctx.product==='all'||ctx.product==='android')&&uniqueAndroid.has(ctx.view)){
      productTag('android',card);button('打开 '+titles.android+' 功能',card,()=>openScoped('android',ctx.view));
    }
    if(ctx.view==='devices'&&(ctx.product==='all'||ctx.product==='drive')){
      productTag('drive',card);button('打开 '+titles.drive+' 激活设备',card,()=>openScoped('drive','devices'));
    }
    if(!card.querySelector('button'))el('p','所选产品尚无对应功能。',card,'muted');
  }
  async function mount(force=false){
    const active=route;
    if(!active||active.mode==='legacy')return;
    const signal=controller.signal;
    const root=el('div',undefined,get('view-unified'),'view-pane unified-content');
    activeRoot=root;
    const ctx={root,view:active.view,product,signal,api:initApi(signal),openScoped,role:session.role,force};
    try{
      if(active.mode==='drive-scoped'){
        if(!driveView[active.view]){scopedEntries(ctx);return;}
        root.classList.add('drive-embedded');
        await driveRenderer({root,view:driveView[active.view],signal,onMessage:message});
      }else if(dashboard.has(active.view))await renderDashboard(ctx,force);
      else if(support.has(active.view))await renderSupport(ctx);
      else if(management.has(active.view))await renderManagement(ctx);
      else scopedEntries(ctx);
    }catch(e){
      if(signal.aborted)return;
      root.replaceChildren();el('p',e.message||'数据无法加载',root,'muted');
      button('重试',root,()=>navigate(active.view,{scoped:active.target,force:true}));
    }
  }
  return {plan,mount,refresh:()=>navigate(route?.view||'overview',{scoped:route?.target,returnView:route?.returnView,force:true}),scope:()=>product};
}

export const unifiedConsoleStyle = `
.product-choice.segmented{display:inline-flex;flex:none;gap:2px;border-radius:var(--control-radius);background:var(--card-sub);padding:3px;align-items:center}
.product-choice.segmented button{border:0;background:transparent;padding:4px 10px;min-height:32px;font-size:13px;white-space:nowrap;color:var(--fg)}
.product-choice.segmented button[aria-pressed=true]{background:var(--sel);color:var(--accent);font-weight:650}
.product-choice.segmented button:disabled{opacity:1}
.unified-content{min-width:0}
.scoped-operation-banner{display:flex;justify-content:space-between;align-items:center;gap:12px;background:var(--sel);color:var(--fg);border:1px solid var(--line);border-radius:var(--panel-radius);padding:12px}
.scoped-operation-banner>div{min-width:0}
.unified-notice{border-color:var(--warn);background:var(--warn-bg)}
.unified-kpis{margin-top:12px}
.unified-kpis .kpi-card{min-width:0}
.unified-contributions{display:grid;gap:6px;width:100%;border-top:1px solid var(--line);padding-top:7px}
.unified-contribution{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:3px}
.unified-contribution small{flex-basis:100%;overflow-wrap:anywhere}
.product-badge{white-space:nowrap}
.product-badge.product-android,.badge[data-product=android]{background:var(--sel);color:var(--accent)}
.product-badge.product-drive,.badge[data-product=drive]{background:var(--ok-bg);color:var(--ok)}
.unified-product-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px;margin-top:12px}
.unified-product-card{padding:12px;border-radius:var(--panel-radius);background:var(--card-sub);display:grid;gap:8px;justify-items:start;min-width:0}
.unified-legend,.unified-range{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
.unified-range input,.unified-range select{min-width:0;max-width:100%}
.unified-plot{display:flex;gap:3px;height:140px;margin-top:12px;border-bottom:1px solid var(--line);align-items:end}
.unified-plot-slot{display:flex;align-items:end;gap:1px;flex:1;min-width:0;height:100%}
.unified-bar{flex:1;min-width:0;border-radius:2px 2px 0 0}
.unified-bar.product-android{background:var(--accent)}
.unified-bar.product-drive{background:var(--ok)}
.unified-bar.missing{background:repeating-linear-gradient(135deg,transparent,transparent 3px,var(--line) 3px,var(--line) 4px);opacity:.5}
.unified-plot-ends{display:flex;justify-content:space-between;gap:10px;margin-bottom:8px}
.drive-embedded .view{display:grid;gap:var(--gap);min-width:0}
@media(max-width:767px){
 .topbar{flex-wrap:wrap;gap:4px;padding-top:6px;padding-bottom:6px}
 .topbar-left:has(.product-choice.segmented){flex:1 1 100%;min-width:0}
 .product-choice.segmented{width:100%;justify-content:stretch}
 .product-choice.segmented button{flex:1;min-width:0;min-height:36px;padding-inline:5px}
 .topbar-actions{margin-left:auto}
 .scoped-operation-banner{flex-wrap:wrap}
 .unified-range input{flex:1 1 105px}
}
`;
