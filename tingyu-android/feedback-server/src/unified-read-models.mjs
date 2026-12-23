import {getAdminTelemetrySummary,getAdminTelemetryListening,toCnDay,shiftCnDay} from './telemetry.mjs';
import {forwardDrive,hasDriveAccess} from './console-products.mjs';

const DAY=86400000,CN=8*3600000;
const modules=new Set(['overview','trends','feedback','diagnostics','issues','announcements','entitlements']);
const metric=(value,note,status,reason)=>({value:value==null||!Number.isFinite(Number(value))?null:Number(value),status:status||(value==null?'unavailable':'available'),reason:reason||(value==null?'no_records':status==='partial'?'partial_scope':null),note});
const missing=(note,reason='not_collected')=>metric(null,note,undefined,reason);
const legacyTelemetryNote='旧版车机可能共用此匿名统计来源，历史记录无法准确按产品拆分；不与车机新统计相加。';
const releaseCache=new WeakMap();
const monitorCache=new WeakMap();
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const rows=async(env,sql,a=[])=>(await env.DB.prepare(sql).bind(...a).all()).results||[];
const first=(env,sql,a=[])=>env.DB.prepare(sql).bind(...a).first();
const payload=async p=>{const r=await p;if(!r.ok)throw new Error('source_unavailable');return r.json();};
function date(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return null;const n=Date.parse(s+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:null;}
function range(u){
 const today=toCnDay(),mode=u.searchParams.get('range')||'7d';
 let until=date(u.searchParams.get('until'))??date(today),since=date(u.searchParams.get('since'));
 if(since==null)since=until-((mode==='today'?1:mode==='30d'?30:mode==='90d'?90:7)-1)*DAY;
 if(since>until||until>date(today)||until-since>89*DAY)throw new RangeError('invalid_range');
 return {since:new Date(since).toISOString().slice(0,10),until:new Date(until).toISOString().slice(0,10),sinceMs:since-CN,untilMs:until+DAY-CN,today,todayPartial:until===date(today),timezone:'Asia/Shanghai'};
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
  if(q('issue'))add("COALESCE(NULLIF((SELECT merged_issue_id FROM feedback_links WHERE feedback_id=feedback.id),''),issue_id)=?",q('issue'));
  const cat=q('category');if(cat)add('category=?',cat);
  if(q('version'))add('(version=? OR CAST(version_code AS TEXT)=?)',q('version'),q('version'));
  if(q('model'))add('model=?',q('model'));if(q('os'))add('os=?',q('os'));
  // Android feedback has no captured release channel; never fabricate a value.
  if(q('channel'))return {status:'unsupported',items:[],total:null,note:'Android 反馈尚无结构化发布渠道，不能按该条件筛选。'};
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
  return {status:'ok',items:list.map(r=>({product:'android',id:r.id,createdAt:r.created_at,status:r.status,normalizedStatus:nativeStatus(r.status),category:r.category,channel:null,versionName:r.version,versionCode:r.version_code,description:r.description,hasLog:Number(r.log_bytes)>0,logBytes:Number(r.log_bytes)||0,reportKind:r.category==='crash'?'crash':r.category==='stutter'?'performance':'diagnostic',deviceModel:r.model||null,os:r.os||null,severity:r.severity,issueId:r.issue_id,fixCommit:r.fix_commit,fixNote:r.fix_note})),total:Number(count.total),trend};
 }
 if(module==='issues'){
  // The upload path already creates evidence-derived issue IDs; unique ungrouped records use random IDs.
  // Do not invent clusters: only a repeated persisted ID or a real manually recorded issue is eligible.
  const base=`WITH linked AS (SELECT f.*,COALESCE(NULLIF(l.merged_issue_id,''),f.issue_id) group_id
    FROM feedback f LEFT JOIN feedback_links l ON l.feedback_id=f.id WHERE f.phase='ready' AND f.expires_at>?),
    eligible AS (SELECT group_id FROM linked WHERE group_id!='' GROUP BY group_id
      HAVING count(*)>1 OR EXISTS(SELECT 1 FROM issue_notes n WHERE n.issue_id=group_id))`;
  const {w,a,add,q}=queryParams(u,'1=1',[]);
  if(q('category'))add('category=?',q('category'));
  if(q('version'))add('(version=? OR CAST(version_code AS TEXT)=?)',q('version'),q('version'));
  if(q('model'))add('model=?',q('model'));
  if(q('issueStatus'))add("COALESCE(n.workflow_stage,'pending_confirm')=?",q('issueStatus'));
  search(add,['group_id','description','n.title'],q('q'));
  const criteria=w.join(' AND ');
  const selected=` FROM linked f JOIN eligible e USING(group_id) LEFT JOIN issue_notes n ON n.issue_id=f.group_id WHERE ${criteria}`;
  const [list,count]=await Promise.all([
   rows(env,`${base} SELECT group_id id,MAX(n.title) title,MAX(n.workflow_stage) workflow_stage,MIN(category) category,
    count(*) report_count,count(DISTINCT CASE WHEN model!='' OR os!='' THEN model||char(0)||os END) environment_count,
    group_concat(DISTINCT NULLIF(version,'')) versions,group_concat(DISTINCT NULLIF(model,'')) models,
    MIN(created_at) first_seen,MAX(created_at) last_seen,MAX(n.target_version) target_version,MAX(n.fixed_version) fixed_version,
    MAX(n.fix_commit) fix_commit,MAX(n.priority_label) priority_label,MAX(n.ai_analysis) analysis,MAX(n.updated_at) note_updated ${selected}
    GROUP BY group_id ORDER BY last_seen DESC,id DESC LIMIT ?`,[now,...a,limit]),
   first(env,`${base} SELECT count(DISTINCT group_id) total ${selected}`,[now,...a])
  ]);
  return {status:'ok',items:list.map(r=>({product:'android',id:r.id,title:r.title||null,category:r.category,
    status:r.workflow_stage||'pending_confirm',reportCount:Number(r.report_count),environmentCount:Number(r.environment_count),
    affectedDevices:null,versions:(r.versions||'').split(',').filter(Boolean),models:(r.models||'').split(',').filter(Boolean),
    firstSeenAt:r.first_seen,lastSeenAt:r.last_seen,createdAt:r.last_seen,targetVersion:r.target_version||null,
    fixedVersion:r.fixed_version||null,fixCommit:r.fix_commit||null,priorityLabel:r.priority_label||null,analysis:r.analysis||null,noteUpdatedAt:r.note_updated||null})),
    total:Number(count.total),note:'依据既有问题编号与人工归并；反馈条数和环境组合不是独立设备数。'};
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
async function androidReleaseSummary(env,u){
 const now=Date.now(),cached=releaseCache.get(env.DB);
 if(u.searchParams.get('fresh')!=='1'&&cached?.until>now)return cached.value;
 const [records,recent]=await Promise.all([
  rows(env,"SELECT p.channel,p.latest_version_name version_name,p.latest_version_code version_code,p.update_enabled,r.published_at FROM update_policies p LEFT JOIN releases r ON p.release_id=r.id WHERE p.channel IN ('stable','private_beta','testing')"),
  first(env,"SELECT id,channel,version_name,version_code,published_at FROM releases WHERE status='published' AND published_at>0 ORDER BY published_at DESC,id DESC LIMIT 1")
 ]);
 const channels={stable:null,private_beta:null,testing:null};
 for(const r of records)channels[r.channel]={versionName:r.version_name,versionCode:r.version_code,publishedAt:r.published_at||null,updateEnabled:Boolean(r.update_enabled)};
 const value={channels,recentRelease:recent?{id:recent.id,channel:recent.channel,versionName:recent.version_name,versionCode:recent.version_code,publishedAt:recent.published_at}:null,releaseStatus:'ok'};
 releaseCache.set(env.DB,{until:now+30000,value});return value;
}
function check(id,label,status,checkedAt,note,extra={}){return {id,label,status,checkedAt:checkedAt||null,note,...extra};}
function readCheck(id,label,result,now,allowed=true){return check(id,label,allowed?(result.status==='fulfilled'?'available':'error'):'not_requested',allowed?now:null,
 allowed?'当前管理数据读取结果，可能复用短时缓存。':'当前角色未获此项管理数据权限。');}
function scopedServiceStatus(checks,now,sourceStatus){
 return {status:sourceStatus==='ok'?'available':sourceStatus==='partial'?'partial':'unavailable',checkedAt:now,
  scope:'management-read-and-stored-monitor',note:'仅汇总当前管理接口读取及已有巡检记录；未主动探活、不代表全部线上业务、支付或音源可用性。',checks};
}
// Reuse the existing persisted release probes and diagnostic upload/quota ledger.
// Never call releases.overview(): it can trigger a network probe and write on a GET.
async function androidMonitor(env,u){
 const now=Date.now(),prior=monitorCache.get(env.DB);
 if(u.searchParams.get('fresh')!=='1'&&prior?.until>now)return prior.value;
 const [gate,nodes]=await Promise.allSettled([
  first(env,"SELECT (SELECT value FROM settings WHERE key='uploads_enabled') uploads,(SELECT bytes FROM quota WHERE id=1) bytes"),
  rows(env,"SELECT node_type,accessible,integrity_ok,last_checked_at,http_status,latency_ms FROM download_nodes WHERE release_id=(SELECT release_id FROM update_policies WHERE channel='stable') AND node_type IN ('cnb-primary','github-backup') ORDER BY last_checked_at DESC LIMIT 8")
 ]);
 const result=[];
 if(gate.status==='fulfilled'){
  const g=gate.value||{},configured=g.uploads==='true'&&env.UPLOADS_ENABLED==='true';
  result.push(check('feedback-upload','诊断反馈接收开关',g.uploads==null?'not_checked':configured?'configured':'paused',now,'现有 D1 管理开关与 Worker 配置合成；这是接收配置，不是上传端到端探测。'));
  const limit=Number(env.STORAGE_LIMIT_BYTES||268435456);
  result.push(check('feedback-r2-quota','私有 R2 诊断占用',g.bytes==null?'not_checked':'available',now,'现有诊断存储额度台账，不是 Cloudflare 全账户账单或实际全盘用量。',
    {value:g.bytes==null?null:Number(g.bytes),limit:Number.isFinite(limit)&&limit>0?limit:null,unit:'bytes'}));
 }else result.push(check('feedback-monitor','反馈与诊断额度记录','error',now,'当前无法读取已有配置和额度台账。'));
 for(const [id,label] of [['cnb-primary','正式版 CNB 下载节点'],['github-backup','正式版 GitHub 下载节点']]){
  if(nodes.status==='rejected'){result.push(check(id,label,'error',now,'无法读取已有巡检结果。'));continue;}
  const row=nodes.value.find(x=>x.node_type===id),at=Number(row?.last_checked_at||0);
  const state=!at?'not_checked':now-at>2*3600000?'stale':row.accessible&&row.integrity_ok?'online':'failed';
  result.push(check(id,label,state,at,'现有 Cloudflare 边缘轻量字节及长度巡检，仅当前正式策略关联版本；不等于大陆直连速度或完整 APK 哈希校验。',
    {httpStatus:row&&Number(row.http_status)>0?Number(row.http_status):null,latencyMs:row&&Number(row.latency_ms)>=0&&at?Number(row.latency_ms):null}));
 }
 const value={checks:result,partial:gate.status==='rejected'||nodes.status==='rejected'};
 monitorCache.set(env.DB,{until:now+30000,value});return value;
}

async function androidOverview(env,u,role){
 const now=Date.now(),today=toCnDay(now),yesterday=shiftCnDay(today,-1);
 const [telemetry,listening,feedback,cards,accounts,releases,monitor]=await Promise.allSettled([
   payload(getAdminTelemetrySummary(u,env)),payload(getAdminTelemetryListening(u,env)),
   first(env,"SELECT COALESCE(SUM(status='pending'),0) pending,COALESCE(SUM(log_key IS NOT NULL AND log_key!='' AND log_bytes>0),0) logs,(SELECT count(*) FROM issue_notes WHERE workflow_stage IN ('confirmed','fixing','pending_test','reopened')) pending_issues FROM feedback WHERE phase='ready' AND expires_at>?",[now]),
   role==='admin'?first(env,"SELECT count(*) cards,COALESCE(SUM(redeemed_at>0),0) used_cards FROM pro_cards"):Promise.resolve(null),
   role==='admin'?first(env,"SELECT count(*) active_pro FROM pro_accounts WHERE status='active' AND tier='pro' AND (pro_expires_at=0 OR pro_expires_at>?)",[now]):Promise.resolve(null),androidReleaseSummary(env,u),androidMonitor(env,u)
 ]);
 const t=telemetry.status==='fulfilled'?telemetry.value:null,l=listening.status==='fulfilled'?listening.value:null,f=feedback.status==='fulfilled'?feedback.value:null,c=cards.status==='fulfilled'?cards.value:null,a=accounts.status==='fulfilled'?accounts.value:null;
 const k=t?.kpis||{},meta=t?.coverageMeta||{},lk=l?.kpis||{},lm=l?.coverageMeta||{};
 const hasDay=d=>Boolean(meta.startedDay&&meta.startedDay<=d);
 const collectionOpen=meta.telemetryEnabled===true&&!['disabled_by_admin','paused_quota_guard'].includes(meta.throttleMode);
 const observedCurrent=value=>hasDay(today)&&(collectionOpen||Number(value)>0)?value:null;
 const pausedStatus=!collectionOpen?'partial':undefined;
 const d=t?.downloads;
 const sourceMetric=(value,note,source,reason='no_records',status)=>metric(value,note,value==null?undefined:status,value==null?(source?reason:'source_error'):status==='partial'?'partial_scope':null);
 const telemetryReason=meta.startedDay&&!collectionOpen?'collection_paused':meta.telemetryEnabled===false&&!meta.startedDay?'not_collected':'no_records';
 const downloadKnown=Boolean(d&&(Number(d.totalCumulativeDownloads)>0||(Array.isArray(d.versions)&&d.versions.some(v=>Number.isFinite(v.githubDownloads)||Number.isFinite(v.cnbDownloads)))));
 const m={
  activeRecentDevices:sourceMetric(meta.activeWindowMinutes===20?observedCurrent(k.activeRecentDevices):null,'按近20分钟有效心跳独立安装记录计算。'+legacyTelemetryNote,t,meta.activeWindowMinutes&&meta.activeWindowMinutes!==20?'incomparable':telemetryReason,pausedStatus),
  dauToday:sourceMetric(observedCurrent(k.dauToday),'北京时间今日截至当前的去重活跃设备，不等于人数。'+legacyTelemetryNote,t,telemetryReason,pausedStatus),
  dauYesterday:sourceMetric(hasDay(yesterday)&&(collectionOpen||Number(k.dauYesterday)>0)?k.dauYesterday:null,'北京时间昨日完整自然日的去重活跃设备。'+legacyTelemetryNote,t,telemetryReason,pausedStatus),
  newToday:sourceMetric(observedCurrent(k.newToday),'北京时间首次被观测的安装记录，不等于真实新增用户。'+legacyTelemetryNote,t,telemetryReason,pausedStatus),
  totalObservedDevices:sourceMetric(meta.startedDay?k.totalObservedDevices:null,'累计观测安装记录，不等于历史总安装量。'+legacyTelemetryNote,t,telemetryReason),
  cumulativeDownloads:sourceMetric(downloadKnown?d.totalCumulativeDownloads:null,'沿用已有官方下载统计；国内镜像缺官方计数时仅含已获部分。',t,'no_records',d&&!d.cnbOfficialStatsAvailable?'partial':undefined),
  cumulativePlays:sourceMetric(lm.playsStartedDay?lk.cumulativeValidPlays:null,'参与匿名统计设备的有效播放次数。'+legacyTelemetryNote,l),
  cumulativeListeningSeconds:sourceMetric(lm.startedDay?lk.cumulativeTotalSeconds:null,'参与匿名统计设备的累计有效播放时长。'+legacyTelemetryNote,l),
  pendingFeedback:sourceMetric(f?.pending??null,'未过期、已提交且待处理的用户反馈。',f),
  pendingIssues:sourceMetric(f?.pending_issues??null,'已确认、修复中、待测试或重新打开的问题，不含尚未确认的诊断。',f),
  diagnosticReports:sourceMetric(f?.logs??null,'未过期的附日志报告，不代表已确诊异常。',f),
  activatedCards:role==='admin'?sourceMetric(c?.used_cards??null,'曾兑换的 Android 卡密，按卡密记录去重。',c):missing('当前角色无权查看卡密统计。','not_collected'),
  activeEntitlements:missing('Android 会员账号与 Drive 有效设备绑定不可相加。','incomparable'),
  revenue:missing('卡密与权益记录不能证明实际收入。'),
  androidActiveProAccounts:role==='admin'?sourceMetric(a?.active_pro??null,'当前有效 Pro 账号（包括赠予或测试账号，不代表已付费）。',a):missing('当前角色无权查看权益统计。')
 };
 // Historical Android anonymous records may include unsplittable old Drive traffic.
 for(const id of ['activeRecentDevices','dauToday','dauYesterday','newToday','totalObservedDevices','cumulativePlays','cumulativeListeningSeconds']){
  m[id].productAttribution='legacy-mixed';m[id].comparableGroup=null;
 }
 m.cumulativeDownloads.productAttribution='android-download-sources';m.cumulativeDownloads.comparableGroup=null;
 const sourceStatus=[telemetry,listening,feedback,cards,accounts,releases,monitor].every(x=>x.status==='fulfilled')&&monitor.value?.partial!==true?'ok':'partial';
 const checks=[readCheck('telemetry-read','匿名运营统计',telemetry,now),readCheck('listening-read','有效播放统计',listening,now),
  readCheck('feedback-read','反馈与诊断记录',feedback,now),readCheck('cards-read','卡密记录',cards,now,role==='admin'),
  readCheck('accounts-read','权益账号记录',accounts,now,role==='admin'),readCheck('release-read','版本与发布策略',releases,now),
  ...(monitor.status==='fulfilled'?monitor.value.checks:[check('monitor-read','已有巡检记录','error',now,'暂时无法读取已有巡检。')])];
 if(t?.coverageMeta){const mode=meta.throttleMode,used=Number(meta.dailyWritesUsed),budget=Number(meta.dailyWriteBudget);
   checks.push(check('telemetry-guard','匿名统计预算保护',mode==='disabled_by_admin'||mode==='paused_quota_guard'?'paused':mode==='throttled_quota_guard'?'throttled':collectionOpen?'configured':'not_checked',now,
   '现有匿名统计内部写入预算及保护状态，不是 Cloudflare 实际账单。',{value:Number.isFinite(used)?used:null,limit:Number.isFinite(budget)&&budget>0?budget:null,unit:'writes'}));}
 return {status:sourceStatus,generatedAt:now,metrics:m,serviceStatus:scopedServiceStatus(checks,now,sourceStatus),...(releases.status==='fulfilled'?releases.value:{channels:null,recentRelease:null,releaseStatus:'error'}),
   versions:{latestStableVersionName:k.latestStableVersionName||null,latestStableSharePercent:meta.startedDay?k.latestStableSharePercent??null:null,
      versionDistribution:t?.distributions?.byVersion||[],note:'近30日观测版本分布与原始正式版采用率分母。'+legacyTelemetryNote}};
}
async function androidTrends(env,u){
 const [t,l]=await Promise.allSettled([payload(getAdminTelemetrySummary(u,env)),payload(getAdminTelemetryListening(u,env))]);
 const telemetry=t.status==='fulfilled'?t.value:null,listen=l.status==='fulfilled'?l.value:null,coverage=telemetry?.coverageMeta,r=range(u);
 const paused=coverage?.telemetryEnabled===false||['disabled_by_admin','paused_quota_guard'].includes(coverage?.throttleMode);
 const observed=(day,v)=>paused&&day===r.today&&v===0?null:v;
 const daily=new Map((telemetry?.trends?.dailyActiveAndNew||[]).map(x=>[x.day,x])),list=new Map((listen?.trend||[]).map(x=>[x.day,x])),downloads=new Map((telemetry?.downloads?.dailyTrend||[]).map(x=>[x.day,x]));
 const points=(value)=>{const result=[];for(let day=date(r.since);day<=date(r.until);day+=DAY){const str=new Date(day).toISOString().slice(0,10);result.push({day:str,value:value(str),todayPartial:str===r.today});}return result;};
 const series=[
 ['dau','每日活跃设备','台',points(day=>coverage?.startedDay&&day>=coverage.startedDay?observed(day,daily.get(day)?.dau??null):null),telemetry,legacyTelemetryNote],
 ['newDevices','每日新增设备','台',points(day=>coverage?.startedDay&&day>=coverage.startedDay?observed(day,daily.get(day)?.newDevices??null):null),telemetry,legacyTelemetryNote],
 ['listeningSeconds','有效播放时长','秒',points(day=>list.get(day)?.totalSeconds??null),listen,legacyTelemetryNote],
 ['validPlays','有效播放次数','次',points(day=>list.get(day)?.validPlays??null),listen,legacyTelemetryNote],
 ['dailyDownloads','每日下载次数','次',points(day=>downloads.get(day)?.dailyNewDownloads??null),telemetry,'来源为已有下载快照的同口径日增量；国内镜像缺官方统计时仅含已获部分。']
 ];
 return {status:t.status==='fulfilled'&&l.status==='fulfilled'?'ok':telemetry||listen?'partial':'error',generatedAt:Date.now(),series:series.map(([id,label,unit,seriesPoints,source,note])=>({id,label,unit,timezone:'Asia/Shanghai',product:'android',comparableGroup:null,productAttribution:id==='dailyDownloads'?'android-download-sources':'legacy-mixed',status:source?(seriesPoints.some(x=>x.value!=null)?id==='dailyDownloads'&&!telemetry?.downloads?.cnbOfficialStatsAvailable?'partial':'available':'unavailable'):'error',reason:source?seriesPoints.some(x=>x.value!=null)?null:'no_records':'source_error',points:seriesPoints,note})),
 monthly:telemetry?.trends?.monthlyActive||[],note:'未采样日保留缺失；今日为截至当前的数据，不与昨日全天直接比较。'+legacyTelemetryNote};
}
const definitions=[
 ['activeRecentDevices','近20分钟活跃设备','台',false],['dauToday','今日活跃设备','台',false],['dauYesterday','昨日活跃设备','台',false],['newToday','今日新增设备','台',false],
 ['totalObservedDevices','累计观测设备','台',false],['cumulativeDownloads','累计下载','次',false],['cumulativePlays','累计有效播放','次',false],['cumulativeListeningSeconds','累计有效播放时长','秒',false],
 ['pendingFeedback','待处理反馈','条',true],['pendingIssues','待处理异常问题','条',true],['diagnosticReports','附日志诊断报告','条',true],['activatedCards','曾兑换/激活卡密','张',true],['activeEntitlements','权益开通','',false],['revenue','实际收入','元',false],
 ['androidActiveProAccounts','Android 有效 Pro 账号','个',false],['driveActiveBindings','Drive 有效设备绑定','条',false],
 ['driveTrialBindings','免费试用','条',false],['drivePermanentBindings','永久激活','条',false],
 ['driveBetaBindings','内测授权','条',false],['driveLimitedBindings','限时授权','条',false],
 ['driveLaunchTodayUtc','Drive 今日UTC启动观测','ID',false],['driveLaunchYesterdayUtc','Drive 昨日UTC启动观测','ID',false],['driveObservedLaunchIds','Drive 累计启动观测ID','ID',false],['driveDownloadIdDayEvents','Drive 下载去重观测事件','事件',false],['driveVerifiedUpdateEvents','Drive 应用内更新成功观测','次',false],
];
export function aggregateMetrics(product,source){
 const selected=product==='all'?['android','drive']:[product];
 const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
 return definitions.flatMap(([id,label,unit,comparable])=>{
   // An exclusive metric has one applicable product even in the combined overview.
   const owner=id.startsWith('android')?'android':id.startsWith('drive')?'drive':null;
   if(owner&&!selected.includes(owner))return [];
   const applicable=owner?[owner]:selected;
   const contributions=Object.fromEntries(applicable.map(p=>{
     const raw=source[p]?.metrics?.[id]||missing(source[p]?.status==='error'?'数据源暂不可用':'未接入或口径不同',source[p]?.status==='error'?'source_error':'not_collected');
     return [p,{...raw,value:valid(raw.value)?raw.value:null}];
   }));
   const parts=Object.values(contributions),known=parts.filter(x=>valid(x.value));
   let status='unavailable',value=null,aggregation='none';
   if(applicable.length===1&&known.length){value=known[0].value;status=known[0].status==='partial'?'partial':'available';aggregation='single';}
   else if(applicable.length>1){
     // Cross-product anonymous records require BOTH an identical declared group
     // and unambiguous independent product attribution. Existing Android legacy
     // telemetry deliberately does not satisfy that contract.
     const sameGroup=parts.every(x=>x.comparableGroup&&x.productAttribution==='product-only')&&new Set(parts.map(x=>x.comparableGroup)).size===1;
     if(parts.every(x=>valid(x.value)&&x.status==='available')&&(comparable||sameGroup)){
       value=parts.reduce((n,x)=>n+x.value,0);status='available';aggregation='sum';
     }else if(known.length){
       status=known.length===parts.length&&!(comparable||sameGroup)?'incomparable':'partial';aggregation='separate';
     }
   }
   const reason=status==='partial'?'partial_scope':status==='incomparable'?'incomparable':status==='unavailable'?(parts.some(x=>x.reason==='source_error')?'source_error':parts.some(x=>x.reason==='collection_paused')?'collection_paused':parts.some(x=>x.reason==='no_records')?'no_records':parts.some(x=>x.reason==='incomparable')?'incomparable':'not_collected'):null;
   return [{id,label,unit,value,status,reason,aggregation,...(owner?{owner}:{}),note:aggregation==='separate'?'按产品显示真实记录；不可比或缺少完整来源，不显示合计。':known[0]?.note||'未采集或无可靠来源。',contributions}];
 });
}
async function driveRead(req,env,module,limit){
 const u=new URL(req.url);u.pathname='/api/admin/drive/unified-read/'+module;
 if(limit)u.searchParams.set('limit',String(limit));
 // Only the Drive trend refresh needs a new source query after the Android summary warmed its shared cache.
 if((module==='overview'||module==='trends')&&u.searchParams.get('freshDrive')==='1')u.searchParams.set('fresh','1');
 u.searchParams.delete('freshDrive');
 return payload(forwardDrive(new Request(u,{method:'GET',headers:req.headers}),env));
}
const errors={status:'error',note:'数据源暂不可用'};
const sort=(a,b,module)=>Number((module==='announcements'?b.updatedAt:b.createdAt)||0)-Number((module==='announcements'?a.updatedAt:a.createdAt)||0)||(String(a.id)<String(b.id)?1:String(a.id)>String(b.id)?-1:0)||String(a.product).localeCompare(String(b.product));
// One reading per existing management check. Do not infer an outage from a missing
// historical probe or count a permission-restricted check in the denominator.
export function summarizeServiceChecks(checks) {
 const counts={normal:0,errors:0,attention:0,unknown:0,total:0};
 for(const item of checks){
   const state=item?.status;
   if(['not_requested','not_published'].includes(state))continue;
   counts.total++;
   if(['available','configured','online','verified'].includes(state))counts.normal++;
   else if(['error','failed','unavailable'].includes(state))counts.errors++;
   else if(['paused','throttled','stale','partial'].includes(state))counts.attention++;
   else counts.unknown++;
 }
 return counts;
}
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
 const elapsed={};
 const out=await Promise.allSettled(selected.map(async p=>{
   const start=Date.now();
   try {
     return await (p==='drive'?driveRead(new Request(u,{method:'GET',headers:req.headers}),env,module,limit)
       :module==='overview'?androidOverview(env,u,role):module==='trends'?androidTrends(env,u):androidList(env,module,u,limit));
   } finally { elapsed[p]=Math.max(0,Date.now()-start); }
 }));
 const source=Object.fromEntries(selected.map((p,i)=>{
   const data=out[i].status==='fulfilled'?out[i].value:errors;
   if(module!=='overview')return [p,data];
   const service=data.serviceStatus||scopedServiceStatus([check('management-read','管理接口读取',data.status==='ok'?'available':'error',Date.now(),'仅表示该产品管理接口的读取结果。')],Date.now(),data.status);
   const checks=Array.isArray(service.checks)?service.checks:[];
   return [p,{...data,serviceStatus:{...service,readMs:elapsed[p],summary:summarizeServiceChecks(checks)}}];
 }));
 const partial=Object.values(source).some(s=>s.status!=='ok');
 if(module==='overview')return reply({product,partial,range:range(u),products:source,metrics:aggregateMetrics(product,source)});
 if(module==='trends')return reply({product,partial,range:range(u),products:source,series:Object.values(source).flatMap(s=>s.series||[])});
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
