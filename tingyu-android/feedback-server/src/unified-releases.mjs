import { forwardDrive } from './console-products.mjs';

const channelSet = new Set(['stable','testing','private_beta']);
const statusSet = new Set(['candidate','draft','pending','reviewed','approved','published','withdrawn','rejected','archived','failed','ready','verified']);
const parse = (s,fallback) => { try {return s?JSON.parse(s):fallback;} catch{return fallback;} };
const uint = (v,defaultValue,max) => {
  if(v==null||v==='')return defaultValue;
  if(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)>max)throw Error('invalid_query');
  return Number(v);
};
function filter(url) {
  const p=url.searchParams;
  const page=uint(p.get('page'),1,5000),pageSize=uint(p.get('pageSize'),20,100);
  if(page<1||pageSize<1||page*pageSize>5000)throw Error('page_window_exceeded');
  const from=uint(p.get('from')??p.get('since'),0,8640000000000000),to=uint(p.get('to')??p.get('until'),8640000000000000,8640000000000000);
  const channel=p.get('channel')||'',status=p.get('status')||'';
  if((channel&&!channelSet.has(channel))||(status&&!statusSet.has(status))||from>to)throw Error('invalid_query');
  return {page,pageSize,limit:page*pageSize,from,to,channel,status};
}
function policy(row) {
  const manifest=parse(row.signed_manifest_json,{});
  return {releaseId:row.release_id,versionName:row.latest_version_name,versionCode:row.latest_version_code,
    policyRevision:row.policy_revision,updateEnabled:!!row.update_enabled,forceUpdate:typeof manifest.forceUpdate==='boolean'?manifest.forceUpdate:null,
    minSupportedVersionCode:row.min_supported_version_code,policyAction:row.policy_action};
}
async function androidReleases(env,f) {
  const time='CASE WHEN published_at>0 THEN published_at ELSE created_at END';
  const clauses=[time+'>=?',time+'<=?'],args=[f.from,f.to];
  if(f.channel){clauses.push('channel=?');args.push(f.channel);}
  if(f.status){clauses.push('status=?');args.push(f.status);}
  const where=clauses.join(' AND ');
  const [list,count,policies]=await Promise.all([
    env.DB.prepare('SELECT id,channel,status,version_name,version_code,published_at,created_at,apk_size_bytes,sha256,apk_cert_sha256,force_update,release_notes,download_urls_json,git_commit,min_sdk,abis_json,approved_at FROM releases WHERE '+where+' ORDER BY '+time+' DESC,id ASC LIMIT ?').bind(...args,f.limit).all(),
    env.DB.prepare('SELECT COUNT(*) AS total FROM releases WHERE '+where).bind(...args).first(),
    env.DB.prepare('SELECT channel,release_id,latest_version_name,latest_version_code,policy_revision,update_enabled,policy_action,min_supported_version_code,signed_manifest_json FROM update_policies').all()
  ]);
  const channels={stable:null,private_beta:null,testing:null};
  for(const p of policies.results||[])if(channelSet.has(p.channel))channels[p.channel]=policy(p);
  const items=(list.results||[]).map(r=>{
    const nodes=parse(r.download_urls_json,[]);
    return {product:'android',id:r.id,channel:r.channel,status:r.status,versionName:r.version_name,versionCode:r.version_code,
      publishedAt:r.published_at||null,createdAt:r.created_at,apkSizeBytes:r.apk_size_bytes,sha256:r.sha256,
      apkCertSha256:r.apk_cert_sha256,forceUpdate:!!r.force_update,releaseNotes:r.release_notes,gitCommit:r.git_commit||null,minSdk:r.min_sdk,supportedAbis:parse(r.abis_json,[]),approvedAt:r.approved_at||null,
      downloadChannels:Array.isArray(nodes)?[...new Set(nodes.map(n=>typeof n==='object'&&n?String(n.label||n.type||n.nodeType||'').slice(0,60):'').filter(Boolean))]:[]};
  });
  return {items,total:Number(count?.total||0),channels};
}
async function driveReleases(req,env,f) {
  const url=new URL(req.url);url.pathname='/api/admin/drive/unified-read/releases';url.search='';
  for(const k of ['limit','from','to','channel','status'])if(f[k]!=='')url.searchParams.set(k,String(f[k]));
  const result=await forwardDrive(new Request(url,{method:'GET',headers:req.headers}),env);
  if(!result.ok)throw Error('upstream_unavailable');
  const data=await result.json();
  if(!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||data.total<0||!data.channels)throw Error('upstream_invalid');
  return data;
}
const order=(a,b)=>(Number(b.publishedAt||b.createdAt)-Number(a.publishedAt||a.createdAt))||
  (a.product<b.product?-1:a.product>b.product?1:a.id<b.id?-1:a.id>b.id?1:0);
export async function getUnifiedReleases(req,env,product) {
  let f;try{f=filter(new URL(req.url));}catch(e){return Response.json({error:e.message},{status:400,headers:{'Cache-Control':'no-store'}});}
  const selected=product==='all'?['android','drive']:[product];
  const states={android:{status:'not_selected'},drive:{status:'not_selected'}};
  const items=[];let total=0;let succeeded=0;
  await Promise.all(selected.map(async p=>{
    try{
      const data=await(p==='android'?androidReleases(env,f):driveReleases(req,env,f));
      states[p]={status:'ok',total:data.total,channels:data.channels};
      for(const r of data.items)items.push({...r,product:p});
      total+=data.total;succeeded++;
    }catch{states[p]={status:'unavailable',total:null,channels:null};}
  }));
  const partial=succeeded!==selected.length;
  return Response.json({product,items:items.sort(order).slice((f.page-1)*f.pageSize,f.page*f.pageSize),
    page:f.page,pageSize:f.pageSize,total:succeeded?total:null,partial,products:states,
    paginationScope:partial?'available_products':'requested_products'},
    {status:succeeded?200:503,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
