// Independent release operations read models. No mutations, tokens, signed URLs or raw audit details.
import {forwardDrive} from './console-products.mjs';
const channels=['stable','testing','private_beta'], views=['policies','nodes','history','beta'];
const parse=(s,f={})=>{try{return JSON.parse(s||'{}')}catch{return f}};
const rows=async(db,sql,args=[])=>((await db.prepare(sql).bind(...args).all()).results||[]);
const count=async(db,sql,args=[])=>Number((await db.prepare(sql).bind(...args).first())?.n||0);
export function safeNodeAddress(raw){
 try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password)return{address:null,addressRedacted:true};
  const known=u.origin==='https://cnb.cool'&&u.pathname.startsWith('/tingyu-2026/releases/')||u.origin==='https://github.com'&&u.pathname.startsWith('/huleixin/folia-rear-lyrics/releases/')||u.origin==='https://raw.githubusercontent.com'&&u.pathname.startsWith('/huleixin/folia-rear-lyrics/')||['https://feedback.20262000.xyz','https://tingyu-feedback-api.2473297053.workers.dev'].includes(u.origin)&&/^\/api\/(?:beta\/download|public\/)/.test(u.pathname);
  return{address:known?u.origin+u.pathname:u.origin,addressRedacted:!known||!!u.search||!!u.hash};
 }catch{return{address:null,addressRedacted:true}}
}
const policyRow=r=>{const m=parse(r.signed_manifest_json);return{channel:r.channel,releaseId:r.release_id||null,versionName:r.latest_version_name||null,versionCode:r.latest_version_code??null,policyRevision:r.policy_revision,updateEnabled:!!r.update_enabled,forceUpdate:typeof m.forceUpdate==='boolean'?m.forceUpdate:null,minSupportedVersionCode:r.min_supported_version_code,policyAction:r.policy_action,updatedAt:r.updated_at};};
const releaseActions=['prepare_candidate','approve_candidate','mark_tested','update_draft','verify_node','publish_release','pause_updates','emergency_unlock','update_policy','sync_static_nodes','promote_beta_to_stable','promote_job_started','promote_retry_static_sync'];
async function android(env,v,channel,limit){
 const db=env.DB,condition=channel?' WHERE channel=?':'',args=channel?[channel]:[];
 if(v==='policies'||v==='beta'){
  const p=await rows(db,'SELECT channel,release_id,latest_version_name,latest_version_code,policy_revision,update_enabled,policy_action,min_supported_version_code,signed_manifest_json,updated_at FROM update_policies');
  const items=p.filter(r=>v==='beta'?r.channel==='private_beta':!channel||r.channel===channel).map(policyRow);const channelStates=Object.fromEntries(channels.map(c=>[c,p.some(x=>x.channel===c)?'configured':'not_published']));
  if(v==='policies')return{items,total:items.length,supportedChannels:channels,channelStates};
  const now=Date.now();const [eligibleDevices,activeInvites,developerDevices,testerDevices]=await Promise.all([
   count(db,"SELECT COUNT(*) n FROM beta_devices WHERE status='active' AND (expires_at=0 OR expires_at>?)",[now]),
   count(db,"SELECT COUNT(*) n FROM beta_invites WHERE status='active' AND invite_expires_at>? AND used_count<max_uses",[now]),
   count(db,"SELECT COUNT(*) n FROM beta_devices WHERE status='active' AND role='developer' AND (expires_at=0 OR expires_at>?)",[now]),
   count(db,"SELECT COUNT(*) n FROM beta_devices WHERE status='active' AND role='tester' AND (expires_at=0 OR expires_at>?)",[now])]);
  return{items:[{id:'private_beta',channel:'private_beta',...(items[0]||{}),policyAvailable:items.length>0,eligibleDevices,activeInvites,developerDevices,testerDevices}],total:1,supportedChannels:['private_beta'],channelStates};
 }
 if(v==='nodes'){
  const where=channel?' WHERE r.channel=?':'',a=channel?[channel]:[];const from=' FROM download_nodes n JOIN releases r ON r.id=n.release_id'+where;
  const [list,total]=await Promise.all([rows(db,'SELECT n.id,n.release_id,n.node_type,n.label,n.url,n.accessible,n.http_status,n.verified_size_bytes,n.verified_sha256,n.integrity_ok,n.last_checked_at,r.channel,r.version_name,r.version_code,r.sha256 expected_sha,r.apk_size_bytes expected_size'+from+' ORDER BY n.last_checked_at DESC,n.id LIMIT ?',[...a,limit]),count(db,'SELECT COUNT(*) n'+from,a)]);
  return{items:list.map(r=>({id:r.id,releaseId:r.release_id,channel:r.channel,versionName:r.version_name,versionCode:r.version_code,nodeType:r.node_type,label:r.label,...safeNodeAddress(r.url),status:r.last_checked_at<=0?'not_checked':r.integrity_ok===1&&r.verified_sha256===r.expected_sha&&Number(r.verified_size_bytes)===Number(r.expected_size)?'verified':r.accessible===1?'integrity_failed':'unavailable',verified:r.last_checked_at>0?Boolean(r.integrity_ok===1&&r.verified_sha256===r.expected_sha&&Number(r.verified_size_bytes)===Number(r.expected_size)):null,verifiedAt:r.last_checked_at||null,httpStatus:r.http_status||null,sizeBytes:r.verified_size_bytes||null,sha256:/^[a-f0-9]{64}$/i.test(r.verified_sha256)?r.verified_sha256:null})),total,supportedChannels:channels};
 }
 const where=" WHERE channel IN ('stable','testing','private_beta') AND action IN ("+releaseActions.map(()=>'?').join(',')+')'+(channel?' AND channel=?':'');const a=[...releaseActions,...args];
 const [list,total]=await Promise.all([rows(db,'SELECT seq,at,actor_role,action,channel,release_id,version_name,version_code,policy_revision,result FROM release_audit_logs'+where+' ORDER BY at DESC,seq DESC LIMIT ?',[...a,limit]),count(db,'SELECT COUNT(*) n FROM release_audit_logs'+where,a)]);
 return{items:list.map(r=>({id:String(r.seq),channel:r.channel,releaseId:r.release_id||null,versionName:r.version_name||null,versionCode:r.version_code||null,policyRevision:r.policy_revision||null,action:r.action,result:r.result,createdAt:r.at,actorRole:r.actor_role})),total,supportedChannels:channels};
}
async function drive(req,env,v,channel,limit){
 const url=new URL(req.url);url.pathname='/api/admin/drive/unified-read/release-ops';url.search='';url.searchParams.set('view',v);url.searchParams.set('limit',String(limit));if(channel)url.searchParams.set('channel',channel);
 const res=await forwardDrive(new Request(url,{method:'GET',headers:req.headers}),env);if(!res.ok)throw Error('upstream_unavailable');const data=await res.json();if(!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||data.total<0)throw Error('invalid_upstream');return data;
}
export async function getUnifiedReleaseOps(req,env,product,role){
 const u=new URL(req.url),view=u.searchParams.get('view')||'',channel=u.searchParams.get('channel')||'';const page=Number(u.searchParams.get('page')||1),pageSize=Number(u.searchParams.get('pageSize')||20);
 const result=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(!views.includes(view)||(channel&&!channels.includes(channel))||!Number.isSafeInteger(page)||!Number.isSafeInteger(pageSize)||page<1||pageSize<1||pageSize>100||page*pageSize>5000)return result({error:'invalid_query'},400);
 if(view==='beta'&&role!=='admin')return result({error:'admin_required'},403);
 const selected=product==='all'?['android','drive']:[product],sources={android:{status:'not_selected'},drive:{status:'not_selected'}},items=[];let total=0,ok=0;
 await Promise.all(selected.map(async p=>{try{const d=await(p==='android'?android(env,view,channel,page*pageSize):drive(req,env,view,channel,page*pageSize));sources[p]={status:'ok',total:d.total,supportedChannels:d.supportedChannels||[],channelStates:d.channelStates||null,note:d.note||null};items.push(...d.items.map(r=>({...r,product:p})));total+=d.total;ok++;}catch{sources[p]={status:'unavailable',total:null,reason:'source_unavailable'};}}));
 items.sort((a,b)=>Number(b.createdAt||b.verifiedAt||b.updatedAt||0)-Number(a.createdAt||a.verifiedAt||a.updatedAt||0)||a.product.localeCompare(b.product)||String(a.id||a.channel).localeCompare(String(b.id||b.channel)));
 return result({product,view,page,pageSize,items:items.slice((page-1)*pageSize,page*pageSize),total:ok?total:null,sources,status:ok===selected.length?'ok':ok?'partial':'unavailable'},ok?200:503);
}
