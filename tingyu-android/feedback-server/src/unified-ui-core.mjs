// The two product services remain independent. This controller owns only browser presentation.
export function createUnifiedController({session, navigate, message, renderSupport, renderManagement, renderActivationOps, driveRenderer, renderOverview, renderCharts, renderVersionBars, renderServiceStatus, renderStageWorkshop}) {
  const get = id => document.getElementById(id);
  const titles = {android:'听屿 Android', drive:'听屿 Drive', all:'全部产品'};
  const uniqueAndroid = new Set(['community','ai','security','settings']);
  const combinedBusiness = new Set(['releases','publish','policy','nodes','audit','beta','pro','licenses']);
  const management = new Set(['releases','announcements','pro','publish','policy','nodes','audit','beta','licenses','devices']);
  const support = new Set(['feedback','logs','issues']);
  const dashboard = new Set(['overview','operations','analytics','health']);
  const knownViews=new Set([...dashboard,...support,...management,...uniqueAndroid,'activationOps','grants']);
  const stageWorkshopEnabled=session.role==='admin'&&session.stageWorkshopQaEnabled===true&&typeof renderStageWorkshop==='function';
  if(stageWorkshopEnabled)knownViews.add('stageWorkshop');
  let product = 'all', route = null, controller = null, activeRoot = null, explicitDashboardRefresh = false;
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
    const workshopNav=document.querySelector('[data-view="stageWorkshop"]');
    if(workshopNav)workshopNav.hidden=!stageWorkshopEnabled||product==='drive';
  }
  function updateScope(next) {
    if (!access || !titles[next] || next === product) return;
    product = next;
    try { sessionStorage.setItem('ty_console_product', product); } catch {}
    setSelection();
    const dest=route?.returnView || route?.view || 'overview';
    navigate(dest==='stageWorkshop'&&product==='drive'?'overview':dest);
  }
  for (const b of document.querySelectorAll('[data-console-product]')) {
    b.onclick = () => updateScope(b.dataset.consoleProduct);
  }
  setSelection();

  function navigateProduct(target,view){
    if(access&&['android','drive'].includes(target)){
      product=target;
      try{sessionStorage.setItem('ty_console_product',product);}catch{}
      setSelection();
    }
    navigate(view);
  }
  function cancel() {
    controller?.abort();
    const titleActions=get('dashboard-title-actions'),refresh=get('refresh'),logout=get('logout');
    if(refresh&&logout&&refresh.parentElement!==logout.parentElement)logout.parentElement.insertBefore(refresh,logout);
    if(titleActions){titleActions.replaceChildren();titleActions.hidden=true;}
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    for(const label of document.querySelectorAll('[data-mixed-product-label]'))label.remove();
    if (activeRoot) activeRoot.remove();
    activeRoot = null;
  }
  function openScoped(target, view) {
    if (!['android','drive'].includes(target) || (target==='drive' && !access) || (product!=='all' && product!==target)) return;
    // The global selection remains all if the operator is working across products.
    navigate(view, {scoped:target,returnView:route?.view||view});
  }
  function plan(view, scoped, returnView, historyMode) {
    cancel();
    controller = new AbortController();
    const target = access && (scoped==='android'||scoped==='drive') ? scoped : null;
    const selected=target||product;
    let mode='unified';
    if(view==='stageWorkshop')mode='unified';
    else if(support.has(view)||dashboard.has(view))mode='unified';
    else if(uniqueAndroid.has(view))mode=selected==='drive'?'unified':'legacy';
    else if(combinedBusiness.has(view))mode=selected==='all'?'mixed':selected==='android'?'legacy':'drive-scoped';
    else if(view==='devices'||view==='grants')mode=selected==='android'?'unified':'drive-scoped';
    else if(view==='announcements')mode=target==='android'?'legacy':target==='drive'?'drive-scoped':'unified';
    else if(!access)mode='legacy';
    route = {view, target, mode, returnView:returnView||view};
    const box = get('scoped-operation-banner');
    box.replaceChildren();
    const label=target||(mode==='legacy'&&product==='all'?'android':mode==='drive-scoped'&&product==='all'?'drive':null);
    box.hidden = !access || !label;
    if (!box.hidden) {
      const n = el('div', undefined, box);
      el('strong', '操作目标：'+titles[label], n);
      el('p', '仅对该产品生效；全局筛选为「'+titles[product]+'」。', n, 'muted');
      if(['releases','publish'].includes(view))el('p','最终发布使用本机验签 CLI（apksigner + aapt2）。',n,'muted');
      if(target)button('返回统一列表', box, () => navigate(route.returnView));
    }
    if(historyMode!=='none'){
      const next={view,product,target,returnView:route.returnView};
      const prior=history.state?.tingyuAdmin;
      if(historyMode==='replace'||!prior)history.replaceState({...history.state,tingyuAdmin:next},'');
      else if(JSON.stringify(prior)!==JSON.stringify(next))history.pushState({tingyuAdmin:next},'');
    }
    return mode;
  }
  function restoreHistory(initial=false){
    const state=history.state?.tingyuAdmin;
    const view=knownViews.has(state?.view)?state.view:'overview';
    if(access&&['all','android','drive'].includes(state?.product))product=state.product;
    if(!access)product='android';
    try{sessionStorage.setItem('ty_console_product',product);}catch{}
    setSelection();
    const scoped=access&&['android','drive'].includes(state?.target)&&(product==='all'||product===state.target)?state.target:null;
    const returnView=knownViews.has(state?.returnView)?state.returnView:view;
    navigate(view,{scoped,returnView,force:true,historyMode:initial?'replace':'none'});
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
          e.status=r.status;
          // Drive activation mutations report structured field failures, never surface arbitrary server text.
          if(normalized.pathname.startsWith('/api/admin/drive/activation-config')){
            try{const error=await r.json();if(typeof error?.error==='string'&&/^[a-z0-9_]{1,64}$/.test(error.error))e.code=error.error;if(typeof error?.field==='string'&&/^[A-Za-z0-9_.\[\]-]{1,80}$/.test(error.field))e.field=error.field;}catch{}
          }
          throw e;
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
  function trendDataNotice(root,response,scope){
    const selected=scope==='all'?['android','drive']:[scope];
    const series=Array.isArray(response?.series)?response.series:[];
    const missing=selected.filter(p=>['dau','newDevices'].some(id=>!series.some(s=>s.product===p&&s.id===id&&s.points?.some(x=>x.value!=null))));
    const failed=selected.filter(p=>!response.products?.[p]||['error','unavailable','partial'].includes(response.products[p].status));
    const legacy=series.some(s=>s.product==='android'&&/旧版车机/.test(s.note||''));
    if(missing.length||failed.length||response.partial){
      const box=el('section',undefined,root,'workbench-notice');
      const copy=el('div',undefined,box);
      if(failed.length||response.partial)el('strong','部分来源数据暂不可用',copy);
      if(missing.length)el('p',missing.map(p=>titles[p]).join('、')+' 部分日活或新增趋势尚未接入／暂无有效记录。',copy,'muted');
      button('查看数据接入情况',box,()=>{
        const dialog=el('dialog',undefined,root,'workbench-data-dialog');
        dialog.setAttribute('aria-label','趋势数据接入情况');
        const head=el('header',undefined,dialog,'workbench-section-head');
        el('h2','趋势数据接入情况',head);button('关闭',head,()=>dialog.close());
        const status={available:'已接入',partial:'部分数据',error:'接口异常',unavailable:'暂无数据'};
        const reason={no_records:'暂无有效记录',not_collected:'尚未接入',source_error:'接口异常',incomparable:'口径不同',partial_scope:'部分数据'};
        for(const p of selected){
          const block=el('section',undefined,dialog,'workbench-data-row');productTag(p,block);
          const list=series.filter(s=>s.product===p);
          if(!list.length)el('p',failed.includes(p)?'暂时无法读取该来源':'该范围暂无有效趋势',block,'muted');
          for(const x of list){
            const row=el('div',undefined,block,'workbench-data-row');
            const label=typeof x.label==='string'&&/[\u3400-\u9fff]/.test(x.label)?x.label:'运营趋势';
            el('strong',label+' · '+(reason[x.reason]||status[x.status]||(x.points?.some(v=>v.value!=null)?'已获得记录':'暂无有效记录')),row);
            if(typeof x.note==='string'&&/[\u3400-\u9fff]/.test(x.note))el('p',x.note,row,'muted');
          }
        }
        dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
      },'btn-secondary compact-btn');
    }
    if(legacy)el('p','Android 历史匿名统计可能包含旧版车机观测，不与车机新统计合计。',root,'muted');
  }
  function analytics(root,response) {
    statusNotice(root,response);
    const box=el('section',undefined,root,'workbench-section');
    const head=el('header',undefined,box,'workbench-section-head');
    el('h2','独立产品版本分析',head);
    el('p','近30日观测版本分布与正式版采用率分开计算，不混用版本号。'+(/旧版车机/.test(response.products?.android?.versions?.note||'')?' Android 历史记录可能包含旧版车机观测。':''),box,'muted');
    const grid=el('div',undefined,box,'workbench-compare-grid');
    for(const p of ['android','drive']){
      if(product!=='all'&&product!==p)continue;
      const info=response.products?.[p];
      if(!info)continue;
      const card=el('article',undefined,grid,'workbench-product');card.dataset.product=p;
      const header=el('header',undefined,card,'workbench-section-head');productTag(p,header);
      button('版本管理',header,()=>openScoped(p,'releases'),'btn-secondary compact-btn');
      const version=info.versions||{};
      const known=version.latestStableSharePercent!=null&&Number.isFinite(Number(version.latestStableSharePercent));
      const meta=el('dl',undefined,card,'workbench-compare-rows');
      el('dt','当前正式版',meta);el('dd',info.channels?.stable?.versionName||version.latestStableVersionName||'暂无记录',meta);
      el('dt','当前内测版',meta);el('dd',info.channels?.private_beta?.versionName||'暂无记录',meta);
      el('dt','最新正式版使用率',meta);el('dd',known?format(version.latestStableSharePercent,'%'):'暂无有效记录',meta);
      const rows=Array.isArray(version.versionDistribution)?version.versionDistribution:[];
      if(!rows.length)el('p','暂无可用版本分布，尚未接入或未获得有效观测。',card,'muted');
      else {
        renderVersionBars({root:card,rows:rows.map(r=>({...r,product:p})),product:p});
        const details=el('details',undefined,card);
        el('summary','查看完整版本分布（'+rows.length+' 条）',details);
        const wrap=el('div',undefined,details,'table-scroll');
        const table=el('table',undefined,wrap,'data-table');
        const headers=['版本','渠道','观测设备','近20分钟活跃','占比'];
        const heading=el('tr',undefined,el('thead',undefined,table));for(const h of headers)el('th',h,heading);
        const body=el('tbody',undefined,table);
        const channel={stable:'正式版',private_beta:'私有内测',testing:'旧测试',archive:'历史归档'};
        for(const row of rows){
          const tr=el('tr',undefined,body);
          const vals=[row.versionName||'暂无记录',channel[row.channel]||'其他渠道',format(row.devices,'台'),format(row.activeRecent,'台'),format(row.sharePercent,'%')];
          vals.forEach((v,i)=>{el('td',v,tr).dataset.label=headers[i];});
        }
      }
      const note=el('details',undefined,card);
      el('summary','统计口径',note);
      el('p',typeof version.note==='string'&&/[\u3400-\u9fff]/.test(version.note)?version.note:'采用率使用该产品实际观测样本的相应分母，不与其他产品平均。',note,'muted');
    }
  }
  const ranges={overview:{range:'7d',since:'',until:''},operations:{range:'7d',since:'',until:''}};
  const cache=new Map(); // short-lived operational summaries only, never feedback, credentials or mutations.
  async function getStats(ctx,module,query,force=false,{serverFresh=false,freshDrive=false}={}) {
    const key=module+'?'+query;
    const old=cache.get(key);
    if (!force && old && Date.now()-old.at<15000) return old.data;
    const params=new URLSearchParams(query);
    if(serverFresh)params.set('fresh','1');
    else if(freshDrive)params.set('freshDrive','1');
    const data=await ctx.api('unified/'+module+'?'+params);
    if (!ctx.signal.aborted && !data.partial) {
      if(cache.size>=12)cache.delete(cache.keys().next().value);
      cache.set(key,{at:Date.now(),data});
    }
    return data;
  }
  async function renderDashboard(ctx,force=false,backendFresh=false) {
    const root=ctx.root;
    const controls=get('dashboard-title-actions');
    controls.hidden=false;
    const toolbar=el('div',undefined,controls,'action-row unified-range');
    const rangeState=ranges[ctx.view]||{range:'30d',since:'',until:''};
    const display=el('div',undefined,root,'view-pane workbench-body');
    let sub=null,seq=0;
    const query=()=>new URLSearchParams({product:ctx.product,range:rangeState.range,...(rangeState.range==='custom'?{since:rangeState.since,until:rangeState.until}:{})});
    let select=null,applyCustom=null;
    if(ctx.view==='analytics')el('span','近30日版本观测',toolbar,'muted');
    else if(ctx.view==='health')el('span','实际服务观测与配置状态',toolbar,'muted');
    else{
      select=el('select',undefined,toolbar);
      select.setAttribute('aria-label','统计时间范围');
      for(const [id,label] of [['today','今日'],['7d','近 7 天'],['30d','近 30 天'],['90d','近 90 天'],['custom','自定义']])el('option',label,select).value=id;
      select.value=rangeState.range;
    }
    const refresh=get('refresh');toolbar.append(refresh);
    if(select){
      applyCustom=el('div',undefined,controls,'action-row unified-range unified-custom-range');
      const d1=el('input',undefined,applyCustom),d2=el('input',undefined,applyCustom);d1.type=d2.type='date';
      d1.setAttribute('aria-label','开始日期');d2.setAttribute('aria-label','结束日期');d1.value=rangeState.since;d2.value=rangeState.until;
      applyCustom.hidden=rangeState.range!=='custom';
      select.onchange=()=>{rangeState.range=select.value;applyCustom.hidden=rangeState.range!=='custom';if(rangeState.range!=='custom')void load();};
      button('应用日期',applyCustom,()=>{
        if(!d1.value||!d2.value||d1.value>d2.value||Date.parse(d2.value)-Date.parse(d1.value)>89*86400000){message('请选择有效开始/结束日期（最长90天）','error');return;}
        rangeState.since=d1.value;rangeState.until=d2.value;void load();
      },'btn-primary');
    }
    function loadError(host,retry,label='统计暂时无法读取') {
      host.replaceChildren();el('p',label,host,'muted');
      button('重试',host,retry,'btn-secondary');
    }
    async function load(fresh=false,serverFresh=fresh) {
      sub?.abort(); sub=new AbortController();
      const number=++seq,signal=sub.signal;
      const abort=()=>sub?.abort();ctx.signal.addEventListener('abort',abort,{once:true});
      const valid=()=>!signal.aborted&&!ctx.signal.aborted&&number===seq;
      const scoped={...ctx,signal,api:(path,opt={})=>ctx.api(path,{...opt,signal})};
      const q=query();
      display.replaceChildren();
      const loading=el('p','正在读取统计…',display,'muted');
      try {
        if(ctx.view==='overview'){
          // Overview and trends share Android summary/listening queries. Let
          // overview finish and populate the server cache before requesting the
          // below-fold chart, so a cold parallel pair cannot run both SELECT sets.
          const result=await getStats(scoped,'overview',q,fresh,{serverFresh});
          if(!valid())return;
          loading.remove();
          const rendered=renderOverview({root:display,response:result,product:ctx.product,navigate,navigateProduct,openScoped});
          const normalized=new URLSearchParams(q);
          const range=result?.range;
          if(/^\d{4}-\d{2}-\d{2}$/.test(range?.since||'')&&/^\d{4}-\d{2}-\d{2}$/.test(range?.until||'')){
            normalized.set('since',range.since);normalized.set('until',range.until);
          }
          async function loadPreview(retry=false){
            if(!valid())return;
            if(retry){rendered.trendHost.replaceChildren();el('p','正在读取趋势…',rendered.trendHost,'muted');}
            try{
              // On manual workbench refresh, bypass the old browser chart but
              // reuse the just-warmed Android response. Drive's independent
              // trend cache alone receives freshDrive. A chart-only retry
              // never remounts or re-fetches the successful overview.
              const trend=await getStats(scoped,'trends',normalized,fresh||retry,{
                serverFresh:retry,
                freshDrive:serverFresh&&ctx.product!=='android'&&!retry
              });
              if(!valid())return;
              rendered.trendHost.replaceChildren();
              renderCharts({root:rendered.trendHost,response:trend,compact:true,product:ctx.product,signal});
            }catch{
              if(!valid())return;
              loadError(rendered.trendHost,()=>loadPreview(true),'运营趋势暂时无法读取');
            }
          }
          // Yield one task so the now-visible summary can paint before I/O.
          await new Promise(resolve=>setTimeout(resolve,0));
          if(valid())await loadPreview();
        }else if(ctx.view==='health'){
          const result=await getStats(scoped,'overview',q,fresh,{serverFresh});
          if(!valid())return;loading.remove();renderServiceStatus({root:display,response:result,product:ctx.product});
        }else if(ctx.view==='analytics'){
          const result=await getStats(scoped,'overview',q,fresh,{serverFresh});
          if(!valid())return;
          loading.remove();analytics(display,result);
        }else{
          const result=await getStats(scoped,'trends',q,fresh,{serverFresh});
          if(!valid())return;
          loading.remove();trendDataNotice(display,result,ctx.product);
          renderCharts({root:display,response:result,compact:false,product:ctx.product,signal});
        }
      }catch(e){
        if(!valid())return;
        loadError(display,()=>load(true),e.status===401?'登录已过期，请重新登录':'统计暂时无法读取');
      }finally{ctx.signal.removeEventListener('abort',abort);}
    }
    if(rangeState.range==='custom'&&(!rangeState.since||!rangeState.until)){el('p','请选择开始日期和结束日期。',display,'muted');return;}
    await load(force,backendFresh);
  }
  const driveView={releases:'releases',publish:'publish',policy:'policy',nodes:'nodes',audit:'audit',announcements:'announcements',pro:'licenses',licenses:'licenses',devices:'devices',beta:'grants',grants:'grants'};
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
    const serverFresh=explicitDashboardRefresh;explicitDashboardRefresh=false;
    const root=el('div',undefined,get('view-unified'),'view-pane unified-content');
    activeRoot=root;
    const ctx={root,view:active.view,product:active.target||product,signal,api:initApi(signal),openScoped,role:session.role,force};
    try{
      if(active.view==='stageWorkshop'){
        if(!stageWorkshopEnabled||ctx.product==='drive'){el('p','舞台资源仅供已授权的 Android 隔离测试管理员使用。',root,'muted');return;}
        await renderStageWorkshop({root,signal,message});
      }else if(active.view==='activationOps' && access && (product==='drive'||product==='all')){await renderActivationOps(ctx);}
      else if(active.mode==='drive-scoped'||active.mode==='mixed'){
        if(!driveView[active.view]){scopedEntries(ctx);return;}
        root.classList.add('drive-embedded');
        await driveRenderer({root,view:driveView[active.view],signal,onMessage:message});
      }else if(dashboard.has(active.view))await renderDashboard(ctx,force,serverFresh);
      else if(support.has(active.view))await renderSupport(ctx);
      else if(management.has(active.view))await renderManagement(ctx);
      else scopedEntries(ctx);
    }catch(e){
      if(signal.aborted)return;
      root.replaceChildren();el('p',e.message||'数据无法加载',root,'muted');
      button('重试',root,()=>navigate(active.view,{scoped:active.target,force:true}));
    }
  }
  return {plan,mount,restoreHistory,refresh:()=>{
    explicitDashboardRefresh=route?.mode==='unified'&&dashboard.has(route.view);
    navigate(route?.view||'overview',{scoped:route?.target,returnView:route?.returnView,force:true});
  },scope:()=>product,canStageWorkshop:()=>stageWorkshopEnabled&&product!=='drive'};
}

export const unifiedConsoleStyle = `
.product-choice.segmented{display:inline-flex;flex:none;gap:2px;border-radius:var(--control-radius);background:var(--card-sub);padding:3px;align-items:center}
.product-choice.segmented button{border:0;background:transparent;padding:4px 10px;min-height:32px;font-size:13px;white-space:nowrap;color:var(--fg)}
.product-choice.segmented button[aria-pressed=true]{background:var(--sel);color:var(--accent);font-weight:650}
.product-choice.segmented button:disabled{opacity:1}
.unified-content{min-width:0}
.mixed-product-heading{margin:14px 0 4px;font-size:16px;color:var(--accent)}
.support-detail-grid{display:grid;grid-template-columns:minmax(92px,.45fr) minmax(0,1fr);gap:5px 12px;margin:8px 0}.support-detail-grid dt{color:var(--muted)}.support-detail-grid dd{margin:0;overflow-wrap:anywhere;min-width:0}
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

.dashboard-title-actions{display:flex;gap:8px;align-items:center;justify-content:flex-end;flex-wrap:wrap;margin-left:auto;min-width:0}
.dashboard-title-actions .unified-range{margin:0;gap:6px}
.dashboard-title-actions .unified-custom-range{flex-basis:100%;justify-content:flex-end}
.workbench-body{gap:24px}
.page-heading{flex-wrap:wrap;min-width:0}
.row-top,.section-head,.dialog-head{flex-wrap:wrap}
.row-top>*{min-width:0;overflow-wrap:anywhere}
#view-unified dialog pre{white-space:pre-wrap;overflow-wrap:anywhere}
@media(min-width:768px){.content{max-width:1824px;padding-inline:clamp(24px,2vw,32px)}}
@media(max-width:767px){
 .topbar{flex-wrap:wrap;gap:4px;padding-top:6px;padding-bottom:6px}
 .topbar-left:has(.product-choice.segmented){flex:1 1 100%;min-width:0}
 .product-choice.segmented{width:100%;justify-content:stretch}
 .product-choice.segmented button{flex:1;min-width:0;min-height:36px;padding-inline:5px}
 .topbar-actions{margin-left:auto}
 .scoped-operation-banner{flex-wrap:wrap}
 .unified-range input{flex:1 1 105px}
 .dashboard-title-actions{margin-left:auto;gap:4px}
 .workbench-body{gap:20px}
}
`;
