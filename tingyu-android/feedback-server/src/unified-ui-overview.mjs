// Workbench presentation. All values come from the authorized unified read model.
export function renderUnifiedOverview({root,response,product,navigate,navigateProduct,openScoped}) {
  const titles={android:'听屿 Android',drive:'听屿 Drive'};
  const selected=product==='all'?['android','drive']:[product];
  const byId=new Map((response.metrics||[]).map(m=>[m.id,m]));
  const labels={
    activeRecentDevices:'近20分钟活跃设备',dauToday:'今日活跃设备',dauYesterday:'昨日活跃设备',newToday:'今日新增设备',
    totalObservedDevices:'累计观测设备',cumulativeDownloads:'累计下载次数',cumulativePlays:'累计有效播放次数',cumulativeListeningSeconds:'累计有效播放时长',
    pendingFeedback:'待处理用户反馈',diagnosticReports:'诊断报告',pendingIssues:'待处理异常问题',activatedCards:'已兑换或激活卡密',
    activeEntitlements:'有效权益',revenue:'实际收入',androidActiveProAccounts:'Android 有效 Pro 账号',driveActiveBindings:'Drive 有效设备绑定',
    driveLaunchTodayUtc:'今日启动观测（UTC）',driveLaunchYesterdayUtc:'昨日启动观测（UTC）',driveObservedLaunchIds:'累计启动观测设备',driveDownloadIdDayEvents:'下载观测事件',driveVerifiedUpdateEvents:'应用内已校验更新下载'
  };
  const fixedNotes={
    activeRecentDevices:'按最近20分钟内有心跳的匿名安装标识去重，不代表人数。',
    dauToday:'今天自然日内观测的匿名安装标识去重；截至当前，不和昨日全天直接比较。',
    dauYesterday:'昨日完整自然日观测的匿名安装标识去重；不是人数。',
    newToday:'今天首次观测的匿名安装标识，不等于真实新增人数。',
    totalObservedDevices:'按各自统计库内的匿名安装标识累计去重，不做跨产品人数去重。',
    cumulativeDownloads:'沿用各产品实际可得的官方和应用内下载记录；不同计数渠道不直接相加。',
    cumulativePlays:'参与匿名运营统计的有效播放记录，不代表全量播放。',
    cumulativeListeningSeconds:'参与匿名运营统计的有效播放时长，后台原始单位为秒。',
    pendingFeedback:'尚待处理的工单，按各产品记录统计。',
    diagnosticReports:'附有日志或报告的工单数量，不代表已确认的异常或故障。',
    pendingIssues:'仅统计有明确待处理状态的问题。',
    activatedCards:'按各产品曾兑换或激活的卡密记录统计，不等同于收入或人数。',
    androidActiveProAccounts:'当前有效的 Android Pro 账号（含赠予、测试等非付费权益）。',
    driveActiveBindings:'当前有效的 Drive 授权设备绑定，与 Pro 账号不能相加。',
    activeEntitlements:'各产品权益定义不同，不直接相加。',
    revenue:'仅展示已有实际交易收入记录；不能用卡密数量估算收入。',
    driveLaunchTodayUtc:'按 UTC 自然日记录的启动观测匿名安装标识，与心跳活跃设备统计不同。',
    driveLaunchYesterdayUtc:'昨日 UTC 自然日的启动观测记录；不能等同昨日心跳日活。',
    driveObservedLaunchIds:'Drive 历史启动事件内的匿名安装标识去重，不等同心跳累计观测。',
    driveDownloadIdDayEvents:'Drive 按日期、事件及匿名安装标识等维度去重的下载观测事件，与正式下载量口径不同。',
    driveVerifiedUpdateEvents:'完成应用内更新下载及校验的事件数，不是全量 APK 下载次数。'
  };
  const coreIds=['activeRecentDevices','dauToday','newToday','totalObservedDevices','cumulativeDownloads','cumulativePlays'];
  const productIds=['dauToday','newToday','totalObservedDevices','cumulativeDownloads','pendingFeedback','diagnosticReports','activatedCards','cumulativeListeningSeconds'];
  const reasons={not_collected:'尚未接入',not_supported:'尚未接入',unsupported:'尚未接入',no_records:'暂无有效记录',source_error:'接口异常',incomparable:'口径不同',partial_scope:'部分数据'};
  const sourceError=s=>!s||['error','unavailable','failed'].includes(s.status);
  const real=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
  const numberFmt=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:1});
  function el(tag,text,parent,cls) {
    const n=document.createElement(tag);if(cls)n.className=cls;
    if(text!=null)n.textContent=String(text);if(parent)parent.append(n);return n;
  }
  function button(text,parent,fn,cls='btn-secondary') {
    const b=el('button',text,parent,cls);b.type='button';b.onclick=fn;return b;
  }
  function box(parent,title,action) {
    const pane=el('section',undefined,parent,'workbench-section');
    const head=el('header',undefined,pane,'workbench-section-head');
    el('h2',title,head);
    if(action)button(action[0],head,action[1],'btn-secondary compact-btn');
    return pane;
  }
  function status(part,source=null) {
    if(real(part?.value))return part.status==='partial'?'部分数据':'已接入';
    if(sourceError(source))return '接口异常';
    if(part?.reason&&reasons[part.reason])return reasons[part.reason];
    if(part?.status==='incomparable')return '口径不同';
    if(part?.status==='unsupported'||part?.status==='not_collected'||/未接入|未采集/.test(part?.note||''))return '尚未接入';
    return '暂无有效记录';
  }
  function note(id,p) {
    // Server notes containing Chinese are authoritative fixed statistical descriptions.
    // Raw technical English or exception details are not placed in the operator interface.
    const n=p?.note;
    return typeof n==='string'&&/[\u3400-\u9fff]/.test(n)?n:fixedNotes[id]||'此指标按来源独立统计。';
  }
  function contributing(id,p) {
    const source=response.products?.[p];
    return byId.get(id)?.contributions?.[p]||source?.metrics?.[id]||{value:null,status:'unavailable',reason:sourceError(source)?'source_error':'not_collected'};
  }
  function units(id,unit,value) {
    if(!real(value))return {value:'',unit:''};
    let n=Number(value);
    const duration=id==='cumulativeListeningSeconds'||unit==='秒'||unit==='seconds';
    const u=duration?(n>=3600?'小时':n>=60?'分钟':'秒'):unit==='ID'||unit==='count'&&/Devices|Today/.test(id)?'台':unit==='count'||!unit?(id==='driveVerifiedUpdateEvents'?'次':''):unit;
    if(duration&&u==='小时')n/=3600;
    else if(duration&&u==='分钟')n/=60;
    const full=numberFmt(n)+(u?' '+u:'');
    // Extremely large values stay legible, while the exact value remains in the data detail.
    if(Math.abs(n)>=100000000)return {value:numberFmt(n/100000000),unit:'亿'+(u?u:''),full};
    if(Math.abs(n)>=1000000)return {value:numberFmt(n/10000),unit:'万'+(u?u:''),full};
    return {value:numberFmt(n),unit:u,full};
  }
  function metricText(id,m,source) {
    if(real(m?.value)) {
      const v=units(id,byId.get(id)?.unit||m.unit,m.value);
      return v.value+(v.unit?' '+v.unit:'');
    }
    return status(m,source);
  }
  function tag(parent,p) {const n=el('span',titles[p]||'全部产品',parent,'badge product-badge product-'+p);return n;}
  function version(p,c) {
    const x=response.products?.[p];
    if(x?.releaseStatus==='error')return '版本接口异常';
    const v=x?.channels?.[c];
    if(v?.versionName)return v.versionName;
    if(c==='stable'&&x?.versions?.latestStableVersionName)return x.versions.latestStableVersionName;
    return x?.releaseStatus==='ok'?'暂无版本':'暂无记录';
  }
  function dataDetails(onlyId=null) {
    const d=el('dialog',undefined,root,'workbench-data-dialog');
    d.setAttribute('aria-label','统计口径与数据接入情况');
    const head=el('header',undefined,d,'workbench-section-head');
    el('h2','统计口径与数据接入情况',head);
    button('关闭',head,()=>d.close());
    el('p','观测设备来自自愿参与的匿名统计，安装标识不等于真实用户。不同口径不相加；未知不是零。',d,'muted');
    const metrics=Array.isArray(response.metrics)?response.metrics:[];
    for(const m of metrics.filter(x=>!onlyId||x.id===onlyId)){
      const row=el('article',undefined,d,'workbench-data-row');
      el('h3',labels[m.id]||m.label,row);
      el('p',note(m.id,m),row,'muted');
      for(const p of selected){
        const part=contributing(m.id,p),line=el('div',undefined,row,'workbench-data-part');
        tag(line,p);el('strong',status(part,response.products?.[p]),line);
        if(real(part.value))el('span',numberFmt(part.value)+(m.unit?' '+(m.unit==='ID'?'个安装标识':m.unit):''),line);
        el('p',note(m.id,part),line,'muted');
      }
    }
    if(!metrics.length)el('p','暂无指标口径记录。',d,'muted');
    d.addEventListener('close',()=>d.remove(),{once:true});
    d.showModal();
  }
  const sources=selected.map(p=>({p,value:response.products?.[p]}));
  const missingDrive=selected.includes('drive')&&coreIds.some(id=>!real(contributing(id,'drive').value));
  const anyFailure=sources.some(x=>sourceError(x.value)||x.value?.status==='partial'||x.value?.serviceStatus?.status==='partial'||x.value?.serviceStatus?.status==='unavailable'||x.value?.releaseStatus==='error');
  const missingSelected=selected.some(p=>coreIds.some(id=>!real(contributing(id,p).value)));
  if(anyFailure||missingSelected||response.partial){
    const banner=el('div',undefined,root,'workbench-notice');
    const texts=[];
    if(sources.some(x=>sourceError(x.value)))texts.push('部分来源暂时无法读取，保留已返回的数据。');
    else if(anyFailure||response.partial)texts.push('部分接口数据不完整。');
    if(missingDrive&&!sourceError(response.products?.drive)) {
      const uncollected=coreIds.some(id=>status(contributing(id,'drive'),response.products?.drive)==='尚未接入');
      texts.push(uncollected?'部分 Drive 运营指标尚未接入，当前总览仅包含已获得的数据。':'部分 Drive 运营指标暂无有效记录。');
    } else if(missingSelected&&!anyFailure)texts.push('部分运营指标暂无有效记录。');
    el('p',texts.join(' '),banner);
    button('查看数据接入情况',banner,()=>dataDetails(),'btn-secondary compact-btn');
  }
  const core=box(root,'核心运营指标',['统计口径',()=>dataDetails()]);
  const grid=el('div',undefined,core,'workbench-core-grid');
  for(const id of coreIds) {
    const m=byId.get(id)||{id,value:null,status:'unavailable',unit:'',contributions:{}};
    const c=el('article',undefined,grid,'workbench-kpi');
    c.dataset.metric=id;
    const h=el('div',undefined,c,'workbench-kpi-label');
    el('span',labels[id],h);
    const info=button('i',h,()=>dataDetails(id),'metric-info');
    info.setAttribute('aria-label',labels[id]+'统计口径');
    if(m.status==='incomparable'){
      el('strong','分别统计',c,'workbench-value unavailable');
    } else if(real(m.value)){
      const v=units(id,m.unit,m.value),num=el('div',undefined,c,'workbench-value');
      el('strong',v.value,num);if(v.unit)el('span',v.unit,num,'workbench-unit');
      num.title=v.full;num.setAttribute('aria-label',v.full);
    }else el('strong',status(m,product==='all'?null:response.products?.[product]),c,'workbench-value unavailable');
    const footer=el('div',undefined,c,'workbench-kpi-foot');
    if(id==='dauToday'){
      el('span','截至当前',footer,'muted');
      const yesterday=byId.get('dauYesterday');
      if(real(yesterday?.value)&&yesterday.status!=='incomparable')el('span','昨日 '+metricText('dauYesterday',yesterday),footer,'muted');
    }
    if(id==='newToday')el('span','截至当前',footer,'muted');
    if(m.status==='partial'){
      const known=selected.filter(p=>real(contributing(id,p).value));
      el('span',known.length===1?(known[0]==='android'?'现有 Android 口径':'仅 Drive'):'部分数据',footer,'metric-qualifier');
    }
    if(m.status==='incomparable')el('span','查看下方产品对比',footer,'muted');
  }
  const compare=box(root,'产品运营对比');
  if(selected.includes('android')&&/旧版车机/.test(contributing('dauToday','android').note||''))el('p','Android 历史匿名统计可能包含旧版车机观测，尚不可按产品拆分。',compare,'muted');
  const compareGrid=el('div',undefined,compare,'workbench-compare-grid');
  for(const p of selected){
    const source=response.products?.[p],card=el('article',undefined,compareGrid,'workbench-product');
    card.dataset.product=p;
    const head=el('header',undefined,card,'workbench-section-head');
    tag(head,p);el('span',sourceError(source)?'接口异常':source?.status==='partial'?'部分数据':'已返回数据',head,sourceError(source)?'badge badge-warn':'muted');
    const rows=el('dl',undefined,card,'workbench-compare-rows');
    const missing=new Map();
    for(const id of productIds){
      const part=contributing(id,p);
      if(!real(part.value)){
        // Group unavailable fields by their actual reason; names remain visible
        // and the complete source definition remains in the data detail.
        const why=status(part,source);
        if(!missing.has(why))missing.set(why,[]);
        missing.get(why).push(labels[id]);
        continue;
      }
      el('dt',labels[id],rows);
      const value=el('dd',metricText(id,part,source),rows,'workbench-compare-value');
      value.title=numberFmt(part.value)+(byId.get(id)?.unit?' '+byId.get(id).unit:'');
    }
    // Versions use the release records, not telemetry's observed version strings.
    el('dt','当前正式版',rows);el('dd',version(p,'stable'),rows);
    el('dt','当前内测版',rows);el('dd',version(p,'private_beta'),rows);
    if(missing.size){
      const groups=el('div',undefined,card,'workbench-missing-groups');
      for(const [why,names] of missing){
        const line=el('div',undefined,groups,'workbench-missing-group');
        el('strong',why,line);el('p',names.join('、'),line,'muted');
      }
    }
    const unique=(p==='drive'?['driveLaunchTodayUtc','driveLaunchYesterdayUtc','driveObservedLaunchIds','driveDownloadIdDayEvents','driveVerifiedUpdateEvents']:[]).filter(id=>real(contributing(id,p).value));
    if(unique.length){
      const detail=el('details',undefined,card,'workbench-exclusive');
      el('summary','产品专属观测（非心跳活跃）',detail);
      const list=el('dl',undefined,detail,'workbench-compare-rows');
      for(const id of unique){el('dt',labels[id],list);el('dd',metricText(id,contributing(id,p),source),list);}
    }
    button('详细运营统计',card,()=>navigateProduct(p,'operations'),'btn-secondary compact-btn');
  }
  const trend=box(root,'运营趋势',['查看完整趋势',()=>navigate('operations')]);
  const trendHost=el('div',undefined,trend,'workbench-trend-preview');
  el('p','正在读取趋势…',trendHost,'muted');
  const todo=box(root,'待处理与关注');
  const todoGrid=el('div',undefined,todo,'workbench-small-grid');
  function actionMetric(id,title,view) {
    const m=byId.get(id);if(!m)return;
    const c=button('',todoGrid,()=>navigate(view),'workbench-action-card');
    el('span',title,c,'muted');
    el('strong',m.status==='incomparable'?'分别统计':metricText(id,m),c);
    if(m.status==='partial')el('small','部分数据',c,'metric-qualifier');
    if(id==='diagnosticReports')el('small','附报告工单，不等于故障',c,'muted');
    el('span','查看详情 ›',c,'workbench-action-link');
  }
  actionMetric('pendingFeedback','待处理用户反馈','feedback');
  if(byId.has('pendingIssues')&&real(byId.get('pendingIssues').value))actionMetric('pendingIssues','待处理异常问题','issues');
  actionMetric('diagnosticReports','诊断报告','logs');
  const serviceCard=button('',todoGrid,()=>dataDetails(),'workbench-action-card');
  el('span','数据服务关注',serviceCard,'muted');
  el('strong',anyFailure?'需要关注':'当前读取正常',serviceCard);
  el('small',anyFailure?'存在读取异常或部分结果':'仅代表当前管理数据读取',serviceCard,'muted');
  el('span','查看数据接入 ›',serviceCard,'workbench-action-link');
  const business=box(root,'商业化概况',['管理卡密与权益',()=>navigate('pro')]);
  const businessGrid=el('div',undefined,business,'workbench-small-grid');
  const businessIds=['activatedCards',...(selected.includes('android')?['androidActiveProAccounts']:[]),...(selected.includes('drive')?['driveActiveBindings']:[])];
  for(const id of businessIds){
    const m=byId.get(id);if(!m)continue;
    const c=el('article',undefined,businessGrid,'workbench-small-card');
    el('span',labels[id],c,'muted');
    el('strong',metricText(id,m),c);
    if(m.status==='partial')el('small','部分数据',c,'metric-qualifier');
  }
  const revenue=byId.get('revenue'),details=el('details',undefined,business,'workbench-business-detail');
  el('summary','商业化数据详情',details);
  if(real(revenue?.value))el('p','实际收入：'+metricText('revenue',revenue),details);
  else el('p','实际收入：'+(revenue?.reason==='source_error'?'收入接口异常':'尚未接入可核实的收入统计')+'；不根据卡密数量估算。',details,'muted');
  const ent=byId.get('activeEntitlements');
  if(ent&&real(ent.value))el('p','有效权益：'+metricText('activeEntitlements',ent),details);
  for(const p of selected)if(ent&&real(contributing('activeEntitlements',p).value))el('p',titles[p]+' 有效权益：'+metricText('activeEntitlements',contributing('activeEntitlements',p)),details);
  el('p','Pro 账号与 Drive 设备绑定分别统计，不相加。',details,'muted');
  const releases=box(root,'版本与服务状态',['版本管理',()=>navigate('releases')]);
  const releasesGrid=el('div',undefined,releases,'workbench-compare-grid');
  for(const p of selected){
    const info=response.products?.[p],c=el('article',undefined,releasesGrid,'workbench-product');
    c.dataset.product=p;
    const head=el('header',undefined,c,'workbench-section-head');tag(head,p);
    el('span',sourceError(info)?'数据接口异常':info?.status==='partial'?'部分数据':'数据接口已返回',head,sourceError(info)?'badge badge-warn':'muted');
    const rows=el('dl',undefined,c,'workbench-compare-rows');
    el('dt','正式版',rows);el('dd',version(p,'stable'),rows);
    el('dt','私有内测',rows);el('dd',version(p,'private_beta'),rows);
    el('dt','最新正式版使用率',rows);
    const share=info?.versions?.latestStableSharePercent;
    el('dd',real(share)?numberFmt(share)+'%':'暂无有效记录',rows);
    const recent=info?.recentRelease;
    if(recent?.versionName){
      const ch={stable:'正式版',private_beta:'私有内测',testing:'旧测试'}[recent.channel]||'其他渠道';
      el('dt','最近发布',rows);el('dd',ch+' '+recent.versionName,rows);
      if(real(recent.publishedAt)&&Number(recent.publishedAt)>0){el('dt','发布时间',rows);el('dd',new Date(Number(recent.publishedAt)).toLocaleString('zh-CN',{hour12:false}),rows);}
    }else {el('dt','最近发布',rows);el('dd',info?.releaseStatus==='error'?'读取异常':'暂无记录',rows);}
    const adoption=button('版本分析',c,()=>navigateProduct(p,'analytics'),'btn-secondary compact-btn');
    adoption.setAttribute('aria-label',titles[p]+'版本分析');
  }
  return {trendHost};
}

export const unifiedOverviewStyle = `
.workbench-section{display:grid;gap:12px;min-width:0}
.workbench-section-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.workbench-section-head h2{font-size:18px;line-height:1.4}
.workbench-notice{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-radius:var(--panel-radius);padding:12px 16px;background:var(--warn-bg);border:1px solid var(--line)}
.workbench-notice p{color:var(--fg);flex:1;min-width:min(100%,200px)}
.workbench-core-grid{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr));min-width:0}
.workbench-kpi,.workbench-small-card,.workbench-action-card,.workbench-product{border:1px solid var(--line);border-radius:var(--panel-radius);background:var(--card);min-width:0}
.workbench-kpi{padding:16px;display:flex;flex-direction:column;gap:9px;min-height:116px}
.workbench-kpi-label{display:flex;align-items:flex-start;justify-content:space-between;gap:3px;color:var(--muted);font-size:13px;font-weight:550;line-height:1.35}
.metric-info{position:relative;font:600 11px/1 var(--ui-font);flex:none;width:20px;min-width:20px;min-height:20px;height:20px;border-radius:50%;padding:0;background:transparent;color:var(--muted);border:1px solid var(--line)}
.metric-info::after{content:'';position:absolute;inset:-5px}
.workbench-value{display:flex;align-items:baseline;gap:4px;white-space:nowrap;flex-wrap:nowrap;line-height:1.2;min-width:0}
.workbench-value>strong{font-size:clamp(24px,2.25vw,34px);letter-spacing:-.04em;font-weight:650}
.workbench-unit{font-size:12px;color:var(--muted);white-space:nowrap;flex:none}
.workbench-value.unavailable{font-size:17px;color:var(--muted);letter-spacing:0}
.workbench-kpi-foot{display:flex;gap:4px 8px;flex-wrap:wrap;margin-top:auto;font-size:11px;line-height:1.35}
.workbench-kpi-foot .muted{font-size:11px}
.metric-qualifier{font-size:11px;color:var(--warn);white-space:nowrap}
.workbench-compare-grid{display:grid;align-items:start;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;min-width:0}
.workbench-product{padding:16px;display:grid;align-content:start;gap:12px}
.workbench-product[data-product=android]{border-top:3px solid var(--accent)}
.workbench-product[data-product=drive]{border-top:3px solid var(--ok)}
.workbench-compare-rows{margin:0;display:grid;grid-template-columns:minmax(0,1fr) max-content;column-gap:10px;align-items:baseline}
.workbench-compare-rows dt,.workbench-compare-rows dd{padding:7px 0;border-bottom:1px solid var(--line);margin:0;min-width:0}
.workbench-compare-rows dt{font-size:13px;color:var(--muted)}
.workbench-compare-rows dd{text-align:right;max-width:100%;font-weight:550;white-space:normal;overflow-wrap:anywhere}
.workbench-compare-value{white-space:nowrap!important}
.workbench-missing-groups{display:grid;gap:8px;background:var(--card-sub);border-radius:var(--control-radius);padding:10px 12px;min-width:0}
.workbench-missing-group{display:grid;gap:3px;min-width:0}
.workbench-missing-group strong{font-size:12px;color:var(--warn)}
.workbench-product .unified-chart-grid{grid-template-columns:1fr}
.workbench-exclusive summary,.workbench-business-detail summary{cursor:pointer;color:var(--muted)}
.workbench-small-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:12px;min-width:0}
.workbench-small-card,.workbench-action-card{padding:16px;text-align:left;display:grid;justify-items:start;align-content:start;gap:6px;min-height:94px}
.workbench-small-card strong,.workbench-action-card strong{font-size:22px;line-height:1.25;overflow-wrap:normal}
.workbench-action-card:hover{background:var(--card-sub);border-color:var(--accent)}
.workbench-action-link{font-size:12px;color:var(--accent);margin-top:auto}
.workbench-business-detail{padding:8px 0 0;color:var(--muted)}
.workbench-data-dialog{width:min(680px,calc(100% - 24px));max-height:85dvh;overflow:auto}
.workbench-data-row{padding:12px 0;border-bottom:1px solid var(--line)}
.workbench-data-part{display:flex;align-items:center;gap:5px 8px;flex-wrap:wrap;padding:8px 0}
.workbench-data-part p{flex-basis:100%;margin:0}
.workbench-trend-preview{min-width:0}
#view-unified{container-type:inline-size}
@container(min-width:740px){.workbench-core-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}

@container(min-width:1450px){.workbench-core-grid{grid-template-columns:repeat(6,minmax(0,1fr))}}
@media(max-width:767px){
 .workbench-core-grid{gap:8px}
 .workbench-kpi{padding:12px;min-height:108px;gap:8px}
 .workbench-kpi-label{font-size:12px}
 .workbench-value>strong{font-size:clamp(23px,6.3vw,26px)}
 .workbench-value{gap:3px}
 .workbench-compare-grid{grid-template-columns:1fr}
 .workbench-small-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .workbench-action-card,.workbench-small-card{padding:12px}
 .workbench-small-card strong,.workbench-action-card strong{font-size:18px}
 .workbench-section-head h2{font-size:17px}
}
`;
