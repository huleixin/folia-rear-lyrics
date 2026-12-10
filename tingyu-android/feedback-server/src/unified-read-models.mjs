import {getAdminTelemetrySummary,getAdminTelemetryListening,toCnDay,shiftCnDay} from './telemetry.mjs';
import {forwardDrive,hasDriveAccess} from './console-products.mjs';

const DAY=86400000,CN=8*3600000;
const modules=new Set(['overview','trends','feedback','diagnostics','announcements','entitlements']);
const metric=(value,note,status)=>({value:value==null||!Number.isFinite(Number(value))?null:Number(value),status:status||(value==null?'unavailable':'available'),note});
const missing=note=>metric(null,note);
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const rows=async(env,sql,a=[])=>(await env.DB.prepare(sql).bind(...a).all()).results||[];
const first=(env,sql,a=[])=>env.DB.prepare(sql).bind(...a).first();
const payload=async p=>{const r=await p;if(!r.ok)throw new Error('source_unavailable');return r.json();};
function date(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return null;const n=Date.parse(s+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:null;}
function range(u){
 const today=toCnDay(),mode=u.searchParams.get('range')||'7d';
 let until=date(u.searchParams.get('until'))??date(today),since=date(u.searchParams.get('since'));
 if(since==null)since=until-((mode==='today'?1:mode==='30d'?30:7)-1)*DAY;
 if(since>until||until>date(today)||until-since>89*DAY)throw new RangeError('invalid_range');
 return {since:new Date(since).toISOString().slice(0,10),until:new Date(until).toISOString().slice(0,10),sinceMs:since-CN,untilMs:until+DAY-CN};
}
function queryParams(u,base,args,time='created_at'){
 let w=[base],a=[...args];const add=(sql,...v)=>{w.push(sql);a.push(...v);};const q=k=>u.searchParams.get(k)?.slice(0,160)||'';
 for(const [k,op] of [['since','>='],['until','<']]){if(q(k)){const n=date(q(k));if(n==null)throw new RangeError('invalid_date');add(time+op+'?',n-CN+(k==='until'?DAY:0));}}
 return {w,a,add,q};
}
function search(add,cols,v){if(v)add('('+cols.map(c=>c+' LIKE ?').join(' OR ')+')',...cols.map(()=>'%'+v+'%'));}
function nativeStatus(s){return s==='pending'?'open':s==='fixed'||s==='closed'?'closed':'processing';}
async function androidList(env,module,u,limit){
 const now=Date.now();
 if(module==='feedback'||module==='diagnostics'){
  const {w,a,add,q}=queryParams(u,"phase='ready' AND expires_at>?",[now]);
  if(module==='diagnostics')add("log_key IS NOT NULL AND log_key!='' AND log_bytes>0");
  const cat=q('category');if(cat)add('category=?',cat);
  if(q('version'))add('(version=? OR CAST(version_code AS TEXT)=?)',q('version'),q('version'));
  if(q('model'))add('model=?',q('model'));if(q('os'))add('os=?',q('os'));
  // Android feedback has no captured release channel; never fabricate a value.
  if(q('channel'))return {status:'unsupported',items:[],total:null,note:'Android feedback has no structured release-channel field.'};
  const status=q('status');
  if(status==='open')add("status='pending'");else if(status==='processing')add("status IN ('investigating','verification')");else if(status==='closed')add("status IN ('fixed','closed')");else if(status)add('status=?',status);
  search(add,['id','description'],q('q'));
  const where=w.join(' AND '),[list,count]=await Promise.all([
    rows(env,`SELECT id,created_at,status,category,version,version_code,model,os,severity,substr(description,1,500) description,log_bytes,issue_id,fix_commit,fix_note FROM feedback WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT ?`,[...a,limit]),
    first(env,'SELECT count(*) AS total FROM feedback WHERE '+where,a)
  ]);
  let trend=[];
  if(module==='diagnostics'){
    const r=range(u);
    trend=(await rows(env,`SELECT strftime('%Y-%m-%d',(created_at+28800000)/1000,'unixepoch') day,count(*) value FROM feedback WHERE ${where} AND created_at>=? AND created_at<? GROUP BY day ORDER BY day`,[...a,r.sinceMs,r.untilMs])).map(r=>({day:r.day,value:Number(r.value)}));
  }
  return {status:'ok',items:list.map(r=>({product:'android',id:r.id,createdAt:r.created_at,status:r.status,normalizedStatus:nativeStatus(r.status),category:r.category,channel:null,versionName:r.version,versionCode:r.version_code,description:r.description,hasLog:Number(r.log_bytes)>0,deviceModel:r.model||null,os:r.os||null,severity:r.severity,issueId:r.issue_id,fixCommit:r.fix_commit,fixNote:r.fix_note})),total:Number(count.total),trend};
 }
 if(module==='announcements'){
  const {w,a,add,q}=queryParams(u,'1=1',[],'updated_at');
  if(q('status'))add('status=?',q('status')==='published'?'active':q('status'));if(q('channel'))add('scope=?',q('channel'));if(q('kind'))add('kind=?',q('kind'));
  search(add,['id','title','summary'],q('q'));
  const where=w.join(' AND '),[list,count]=await Promise.all([
    rows(env,`SELECT id,title,summary,kind,status,scope,created_at,updated_at,starts_at,ends_at,revision FROM announcements WHERE ${where} ORDER BY updated_at DESC,id DESC LIMIT ?`,[...a,limit]),
    first(env,'SELECT count(*) AS total FROM announcements WHERE '+where,a)
  ]);
  return {status:'ok',items:list.map(r=>({product:'android',id:r.id,createdAt:r.created_at,updatedAt:r.updated_at,status:r.status,normalizedStatus:r.status,title:r.title,body:r.summary,kind:r.kind,channel:r.scope,startsAt:r.starts_at,endsAt:r.ends_at,revision:r.revision})),total:Number(count.total)};
 }
 if(module==='entitlements'){
  const {w,a,add,q}=queryParams(u,'1=1',[]);
  if(q('kind'))add('card_type=?',q('kind'));const status=q('status');
  if(status==='unused')add("status='active' AND (expires_at=0 OR expires_at>?)",now);
  else if(status==='used')add("status='redeemed'");
  else if(status==='invalid')add("(status IN ('disabled','revoked') OR (status='active' AND expires_at>0 AND expires_at<=?))",now);
  else if(status)add('status=?',status);
  search(add,['id','code_hint'],q('q'));const where=w.join(' AND ');
  const [list,count]=await Promise.all([
    rows(env,`SELECT id,card_type,status,code_hint,created_at,redeemed_at,expires_at,max_devices FROM pro_cards WHERE ${where} ORDER BY created_at DESC,id DESC LIMIT ?`,[...a,limit]),
    first(env,'SELECT count(*) AS total FROM pro_cards WHERE '+where,a)
  ]);
  return {status:'ok',items:list.map(r=>({product:'android',id:r.id,createdAt:r.created_at,status:r.status,normalizedStatus:r.status==='redeemed'?'used':r.status==='active'&&(!r.expires_at||r.expires_at>now)?'unused':'invalid',kind:r.card_type,codeHint:r.code_hint,activatedCount:r.redeemed_at>0?1:0,expiresAt:r.expires_at||null,deviceCap:r.max_devices,redeemedAt:r.redeemed_at||null})),total:Number(count.total)};
 }
 throw new Error('invalid_module');
}
async function androidOverview(env,u,role){
 const now=Date.now(),today=toCnDay(now),yesterday=shiftCnDay(today,-1);
 const [telemetry,listening,feedback,cards,accounts]=await Promise.allSettled([
   payload(getAdminTelemetrySummary(u,env)),payload(getAdminTelemetryListening(u,env)),
   first(env,"SELECT COALESCE(SUM(status='pending'),0) pending,COALESCE(SUM(log_key IS NOT NULL AND log_key!='' AND log_bytes>0),0) logs FROM feedback WHERE phase='ready' AND expires_at>?",[now]),
   role==='admin'?first(env,"SELECT count(*) cards,COALESCE(SUM(redeemed_at>0),0) used_cards FROM pro_cards"):Promise.resolve(null),
   role==='admin'?first(env,"SELECT count(*) active_pro FROM pro_accounts WHERE status='active' AND tier='pro' AND (pro_expires_at=0 OR pro_expires_at>?)",[now]):Promise.resolve(null)
 ]);
 const t=telemetry.status==='fulfilled'?telemetry.value:null,l=listening.status==='fulfilled'?listening.value:null,f=feedback.status==='fulfilled'?feedback.value:null,c=cards.status==='fulfilled'?cards.value:null,a=accounts.status==='fulfilled'?accounts.value:null;
 const k=t?.kpis||{},meta=t?.coverageMeta||{},lk=l?.kpis||{},lm=l?.coverageMeta||{};
 const hasDay=d=>meta.telemetryEnabled===true&&meta.startedDay&&meta.startedDay<=d;
 const d=t?.downloads;
 const m={
  activeRecentDevices:metric(hasDay(today)&&meta.activeWindowMinutes===20?k.activeRecentDevices:null,`Android 心跳独立安装ID，当前窗口 ${meta.activeWindowMinutes??'未知'} 分钟，需正好20分钟才可比较。`),
  dauToday:metric(hasDay(today)?k.dauToday:null,'北京时间今日心跳安装ID去重，非人数。'),
  dauYesterday:metric(hasDay(yesterday)?k.dauYesterday:null,'北京时间昨日心跳安装ID去重，非人数。'),
  newToday:metric(hasDay(today)?k.newToday:null,'北京时间首次观测安装ID，非真实新增用户。'),
  totalObservedDevices:metric(meta.startedDay?k.totalObservedDevices:null,'累计观测安装ID；非真实人数或历史总安装量。'),
  cumulativeDownloads:metric(d&&(d.lastSyncedAt||d.snapshotStartedDay||Number(d.totalCumulativeDownloads)>0)?d.totalCumulativeDownloads:null,'Android 官方/应用内下载口径沿用原统计；CNB 缺官方计数时为部分口径。',d&&!d.cnbOfficialStatsAvailable?'partial':undefined),
  cumulativePlays:metric(lm.playsStartedDay?lk.cumulativeValidPlays:null,'参与统计设备累计有效播放，不代表总用户播放。'),
  cumulativeListeningSeconds:metric(lm.startedDay?lk.cumulativeTotalSeconds:null,'参与统计设备累计有效播放秒数。'),
  pendingFeedback:metric(f?.pending??null,'未过期、已提交且 pending 待处理反馈。'),
  diagnosticReports:metric(f?.logs??null,'未过期附日志报告数，不是确诊异常。'),
  activatedCards:metric(c?.used_cards??null,'曾兑换的 Android 卡密，按卡密记录去重。'),
  activeEntitlements:missing('Android会员账号与Drive有效设备绑定不可相加。'),
  revenue:missing('现有卡密与权益记录不证明实收金额。'),
  androidActiveProAccounts:metric(a?.active_pro??null,'当前有效 Pro 账号（含符合条件的赠予/测试账号，不代表已付费）。')
 };
 return {status:[telemetry,listening,feedback,cards,accounts].every(x=>x.status==='fulfilled')?'ok':'partial',generatedAt:now,metrics:m,
   versions:{latestStableVersionName:k.latestStableVersionName||null,latestStableSharePercent:meta.startedDay?k.latestStableSharePercent??null:null,
      versionDistribution:t?.distributions?.byVersion||[],note:'Android 近30日观测版本分布与其原始稳定版采用率分母；不与Drive版本混算。'}};
}
async function androidTrends(env,u){
 const [t,l]=await Promise.allSettled([payload(getAdminTelemetrySummary(u,env)),payload(getAdminTelemetryListening(u,env))]);
 const telemetry=t.status==='fulfilled'?t.value:null,listen=l.status==='fulfilled'?l.value:null,coverage=telemetry?.coverageMeta;
 const daily=telemetry?.trends?.dailyActiveAndNew||[],list=listen?.trend||[];
 const rows=[
 ['dau','Android 观测日活安装ID','ID',daily.map(r=>({day:r.day,value:coverage?.startedDay&&r.day>=coverage.startedDay?r.dau??null:null}))],
 ['newDevices','Android 首次观测安装ID','ID',daily.map(r=>({day:r.day,value:coverage?.startedDay&&r.day>=coverage.startedDay?r.newDevices??null:null}))],
 ['listeningSeconds','Android 有效播放秒数','秒',list.map(r=>({day:r.day,value:r.totalSeconds??null}))],
 ['validPlays','Android 有效播放次数','次',list.map(r=>({day:r.day,value:r.validPlays??null}))]
 ];
 return {status:t.status==='fulfilled'&&l.status==='fulfilled'?'ok':telemetry||listen?'partial':'error',generatedAt:Date.now(),series:rows.map(([id,label,unit,points])=>({id,label,unit,timezone:'Asia/Shanghai',product:'android',points})),
 monthly:telemetry?.trends?.monthlyActive||[],note:'未采样日不补0；日活独立安装ID不能累加成周/月活跃。'};
}
const definitions=[
 ['activeRecentDevices','近20分钟活跃设备','ID',false],['dauToday','今日活跃设备','ID',false],['dauYesterday','昨日活跃设备','ID',false],['newToday','今日新增观测设备','ID',false],
 ['totalObservedDevices','累计观测设备','ID',false],['cumulativeDownloads','累计下载','次',false],['cumulativePlays','累计有效播放','次',false],['cumulativeListeningSeconds','累计有效播放时长','秒',false],
 ['pendingFeedback','待处理反馈','条',true],['diagnosticReports','附日志诊断报告','条',true],['activatedCards','曾兑换/激活卡密','张',true],['activeEntitlements','权益开通','',false],['revenue','实际收入','元',false],
 ['androidActiveProAccounts','Android 有效Pro账号','账号',false],['driveActiveBindings','Drive 有效设备绑定','绑定',false],['driveLaunchTodayUtc','Drive 今日UTC启动观测','ID',false],['driveLaunchYesterdayUtc','Drive 昨日UTC启动观测','ID',false],['driveObservedLaunchIds','Drive 累计启动观测ID','ID',false],['driveDownloadIdDayEvents','Drive 下载去重观测事件','事件',false],
];
export function aggregateMetrics(product,source){
 const selected=product==='all'?['android','drive']:[product];
 return definitions.flatMap(([id,label,unit,comparable])=>{
   const contributions=Object.fromEntries(selected.map(p=>[p,source[p]?.metrics?.[id]||missing(source[p]?.status==='error'?'数据源暂不可用':'未接入或口径不同')]));
   const known=Object.values(contributions).filter(x=>x.value!=null);
   if(product!=='all'&&!source[product]?.metrics?.[id]&&id.startsWith(product==='android'?'drive':'android'))return [];
   let status='unavailable',value=null;
   if(known.length){
      if(known.length===selected.length){status=known.some(x=>x.status!=='available')?'partial':'available';if(comparable||selected.length===1)value=known.reduce((n,x)=>n+x.value,0);else status='incomparable';}
      else {status='partial';value=known.reduce((n,x)=>n+x.value,0);}
   }
   return [{id,label,unit,value,status,note:product==='all'&&status==='partial'?'仅为有数据产品的部分值，不是全平台总量。':status==='incomparable'?'口径不同，仅看产品贡献，不直接相加。':known[0]?.note||'未采集或无可靠来源。',contributions}];
 });
}
async function driveRead(req,env,module,limit){
 const u=new URL(req.url);u.pathname='/api/admin/drive/unified-read/'+module;
 if(limit)u.searchParams.set('limit',String(limit));
 return payload(forwardDrive(new Request(u,{method:'GET',headers:req.headers}),env));
}
const errors={status:'error',note:'数据源暂不可用'};
const sort=(a,b,module)=>Number((module==='announcements'?b.updatedAt:b.createdAt)||0)-Number((module==='announcements'?a.updatedAt:a.createdAt)||0)||(String(a.id)<String(b.id)?1:String(a.id)>String(b.id)?-1:0)||String(a.product).localeCompare(String(b.product));
export async function getUnifiedReadModel(req,env,module,role){
 const u=new URL(req.url),product=u.searchParams.get('product')||'all';
 if(!modules.has(module)||!['all','android','drive'].includes(product))return reply({error:'invalid_scope'},400);
 if(!['admin','read'].includes(role)||(['announcements','entitlements'].includes(module)&&role!=='admin'))return reply({error:'admin_required'},403);
 if(product!=='android'&&!await hasDriveAccess(req,env))return reply({error:'drive_scope_required'},403);
 const selected=product==='all'?['android','drive']:[product];
 const page=Number(u.searchParams.get('page')||1),pageSize=Number(u.searchParams.get('pageSize')||30);
 if(!Number.isSafeInteger(page)||!Number.isSafeInteger(pageSize)||page<1||pageSize<1||pageSize>100||page*pageSize>5000)return reply({error:'invalid_pagination',maxPrefix:5000},400);
 // Validation before either source sees a request. Existing telemetry APIs use custom Beijing range.
 try{
   for(const k of ['since','until'])if(u.searchParams.has(k)&&date(u.searchParams.get(k))==null)throw new RangeError();
   if(module==='trends'||module==='overview'){const r=range(u);u.searchParams.set('range','custom');u.searchParams.set('since',r.since);u.searchParams.set('until',r.until);}else if(module==='diagnostics'){range(u);}
   if(date(u.searchParams.get('since'))>date(u.searchParams.get('until'))&&u.searchParams.has('until'))throw new RangeError();
 }catch{return reply({error:'invalid_range'},400);}
 const limit=page*pageSize;
 const out=await Promise.allSettled(selected.map(p=>p==='drive'
   ?driveRead(new Request(u,{method:'GET',headers:req.headers}),env,module,limit)
   :module==='overview'?androidOverview(env,u,role):module==='trends'?androidTrends(env,u):androidList(env,module,u,limit)));
 const source=Object.fromEntries(selected.map((p,i)=>[p,out[i].status==='fulfilled'?out[i].value:errors]));
 const partial=Object.values(source).some(s=>s.status!=='ok');
 if(module==='overview')return reply({product,partial,products:source,metrics:aggregateMetrics(product,source)});
 if(module==='trends')return reply({product,partial,products:source,series:Object.values(source).flatMap(s=>s.series||[])});
 const products=Object.fromEntries(selected.map(p=>[p,{status:source[p].status,total:source[p].total??null,note:source[p].note||null}]));
 const allItems=Object.values(source).flatMap(s=>Array.isArray(s.items)?s.items:[]).sort((a,b)=>sort(a,b,module));
 const totals=Object.values(source).map(s=>s.total).filter(n=>Number.isSafeInteger(n));
 const result={product,items:allItems.slice((page-1)*pageSize,limit),page,pageSize,total:totals.length?totals.reduce((n,v)=>n+v,0):null,totalExact:!partial,partial,products};
 if(module==='diagnostics'){
   const r=range(u),points=Object.fromEntries(selected.map(p=>[p,new Map((source[p].trend||[]).map(x=>[x.day,x.value]))]));
   result.trend=[];for(let n=date(r.since);n<=date(r.until);n+=DAY){let day=new Date(n).toISOString().slice(0,10);let row={day,android:null,drive:null,total:null};for(const p of selected)row[p]=source[p].status==='ok'?(points[p].get(day)??0):null;if(selected.every(p=>row[p]!=null))row.total=selected.reduce((a,p)=>a+row[p],0);result.trend.push(row);}
   result.trendScope='北京时间，筛选范围内仍保留的附日志反馈数，不代表确诊异常数。';
 }
 return reply(result);
}
