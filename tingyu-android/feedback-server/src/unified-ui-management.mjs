/** Browser entry, embedded by toString(). No server-specific or secret imports. */
export async function renderUnifiedManagement({root,view,product,signal,api,openScoped,role}) {
  const names={android:'听屿 Android',drive:'听屿 Drive'}, sources=product==='all'?Object.keys(names):[product];
  if (!sources.every(p=>Object.prototype.hasOwnProperty.call(names,p))) return;
  const ann=view==='announcements',cards=['pro','licenses','entitlements','devices'].includes(view);
  const releases=['releases','publish','policy','nodes','audit'].includes(view);
  const module=ann?'announcements':cards?'entitlements':releases?'releases':'';
  const doc=root.ownerDocument;
  function el(parent,tag,text,cls) {
    const n=doc.createElement(tag); if(cls)n.className=cls;if(text!=null)n.textContent=String(text);parent.appendChild(n);return n;
  }
  function btn(parent,label,action,cls='btn-secondary') {const n=el(parent,'button',label,cls);n.type='button';n.addEventListener('click',action);return n}
  function flex(parent){const n=el(parent,'div',null,'actions');Object.assign(n.style,{display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center'});return n}
  function target(p,id){if(!signal.aborted&&sources.includes(p))openScoped(p,id)}
  function tag(parent,p){const n=el(parent,'span',names[p],'badge product-badge product-'+p);n.dataset.product=p;return n}
  const fmtDate=v=>{const m=typeof v==='number'?v:Date.parse(v);return Number.isFinite(m)&&m>0?new Date(m).toLocaleString('zh-CN',{hour12:false}):'未记录'};
  const statuses={draft:'草稿',active:'有效',published:'已发布',scheduled:'定时生效',withdrawn:'已撤回',expired:'已过期',disabled:'已停用',revoked:'已撤销',redeemed:'已兑换',unused:'未使用',used:'已使用',invalid:'失效',ready:'待发布',verified:'已验证',pending:'待审核',reviewed:'已审核',approved:'已批准',rejected:'已拒绝',archived:'已归档',failed:'失败',candidate:'候选',testing:'公开测试'};
  const channels={all:'全部用户',public:'公开',stable:'正式版',private_beta:'私有内测',testing:'公开测试',version_range:'指定版本',specific_beta_devices:'指定内测设备'};
  const kinds={notice:'普通公告',update:'版本更新',maintenance:'维护公告',activity:'活动公告',warning:'重要提醒',trial:'音效试用',monthly:'音效月卡',yearly:'音效年卡',lifetime:'音效永久卡',ai_topup:'AI 次数卡',internal_test:'内部测试卡',hifi_trial:'Hi-Fi 试用',hifi_monthly:'Hi-Fi 月卡',hifi_yearly:'Hi-Fi 年卡',hifi_lifetime:'Hi-Fi 永久卡',full_trial:'全功能试用',full_monthly:'全功能月卡',full_yearly:'全功能年卡',full_lifetime:'全功能永久卡',rear_quality_lifetime:'画质永久卡',permanent:'永久授权',limited:'限时授权',beta:'内测授权'};
  const translate=(dict,key)=>Object.prototype.hasOwnProperty.call(dict,key)?dict[key]:key?'其他（未识别）':'未记录';
  const formatSize=value=>{if(value==null||!Number.isFinite(Number(value))||Number(value)<0)return '未记录';const n=Number(value);return n>=1048576?(n/1048576).toLocaleString('zh-CN',{maximumFractionDigits:2})+' MB':n>=1024?(n/1024).toLocaleString('zh-CN',{maximumFractionDigits:1})+' KB':n.toLocaleString('zh-CN')+' B'};
  const stateClass=s=>['active','published','redeemed','used','verified','approved'].includes(s)?'badge badge-ok':['failed','rejected','revoked','invalid','disabled'].includes(s)?'badge badge-danger':['draft','scheduled','pending','ready','candidate'].includes(s)?'badge badge-warn':'badge';
  function skip(){return signal.aborted}
  if(skip())return;root.replaceChildren();
  const area=el(root,'section',null,'card');area.style.minWidth='0';
  el(area,'h2',ann?'公告管理':cards?'卡密与权益':releases?'版本与发布':'内测授权');
  el(area,'p',ann?'每条公告保留原产品的生效范围、发布时间和展示规则。':cards?'卡密和授权只属于指定产品，不跨产品兑换或合并。':releases?'版本号、使用率与发布渠道按产品分别计算。上传和发布必须指定目标产品。最终发布须经本机安装包核验。':'内测授权按产品管理，互不通用。','muted');
  const actionbar=flex(area);
  function scopedId(p){
    if(ann)return 'announcements';
    if(cards)return p==='android'?'pro':view==='devices'?'devices':'licenses';
    if(!releases)return p==='android'?'beta':'grants';
    return p==='android'?view:'releases';
  }
  for(const p of sources){
    const label=ann?'编辑与创建公告':cards?'卡密与权益管理':!releases?'管理内测授权':view==='publish'?'上传与发布':view==='policy'?'管理更新策略':view==='nodes'?'管理下载节点':view==='audit'?'查看发布记录':'管理版本';
    btn(actionbar,names[p]+' · '+label,()=>target(p,scopedId(p)));
    if(cards&&p==='drive')btn(actionbar,'Drive · 激活与首发运营',()=>target(p,'activationOps'));
    if(cards&&p==='drive'&&view!=='devices')btn(actionbar,'Drive · 激活设备与记录',()=>target(p,'devices'));
  }
  if(!module)return;
  const filters=el(area,'form',null,'filter-grid');Object.assign(filters.style,{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,145px),1fr))',gap:'8px',marginBlock:'16px'});
  const fields={};
  function field(key,label,opts,type='text'){
    const l=el(filters,'label',label);l.style.minWidth='0';const n=el(l,opts?'select':'input');n.name=key;n.style.width='100%';
    if(opts)for(const [v,t] of opts){const o=el(n,'option',t);o.value=v}else{n.type=type;n.maxLength=100}fields[key]=n;return n
  }
  if(!releases)field('q','关键词');
  const statusOpts=ann?['draft','published','active','scheduled','withdrawn','expired']:cards?['unused','used','invalid','expired','disabled','redeemed','active','revoked']:['draft','candidate','pending','reviewed','approved','ready','verified','published','withdrawn','rejected','archived','failed'];
  field('status','状态',[['','全部状态'],...statusOpts.map(k=>[k,statuses[k]])]);
  if(releases)field('channel','渠道',[['','全部渠道'],...['stable','private_beta','testing'].map(k=>[k,channels[k]])]);
  if(cards)field('kind','权益类型',[['','全部权益'],...Object.entries(kinds).filter(([k])=>!['notice','update','maintenance','activity','warning'].includes(k)&&(product==='all'||(product==='drive'?['permanent','limited','beta'].includes(k):!['permanent','limited','beta'].includes(k))))]);
  field(releases?'from':'since','开始日期',null,'date');field(releases?'to':'until','结束日期',null,'date');
  const search=el(filters,'button','应用筛选','btn-primary');search.type='submit';
  btn(filters,'清除',()=>{filters.reset();applied={};load(1)});
  const msg=el(area,'p',null,'muted');msg.setAttribute('role','status');
  const active=el(area,'div');const list=el(area,'div');const pager=flex(area);
  const chosen=new Map();const success=new Set();let cycle=0,controller=null,applied={},page=1,publishing=false;
  signal.addEventListener('abort',()=>{controller?.abort();chosen.clear();success.clear()},{once:true});
  function key(r){return r.product+':'+r.id}
  function label(r){return String(r.title||r.versionName||r.codeHint||(r.kind&&translate(kinds,r.kind))||'未命名记录')}
  const selectable=r=>ann&&(role==='admin'||role==null)&&r.status==='draft'&&/^[a-zA-Z0-9_-]{4,80}$/.test(r.id)&&sources.includes(r.product);
  const batch=ann?el(area,'section'):null;
  function batchView(){
    if(!batch||skip())return;batch.replaceChildren();if(!chosen.size)return;
    el(batch,'h3','待发布公告');for(const r of chosen.values())el(batch,'p',names[r.product]+' · '+label(r)+' · '+translate(channels,r.channel)+' · '+(r._result||'待确认'));
    const pending=[...chosen.values()].filter(r=>!success.has(key(r)));
    if(!pending.length){btn(batch,'完成',()=>{chosen.clear();success.clear();batchView();load(page)});return}
    const b=btn(batch,pending.some(r=>r._result)?'仅重试未成功的产品':'核对发布目标',()=>confirmBatch(pending));b.disabled=publishing;
  }
  function confirmBatch(rows){
    if(skip()||publishing)return;
    const dialog=el(area,'dialog');dialog.style.maxWidth='min(440px,92vw)';dialog.setAttribute('aria-label','确认公告发布');
    el(dialog,'h3','确认公告发布');el(dialog,'p','以下各产品将按各自草稿内保存的内容和规则发布。');
    rows.forEach(r=>el(dialog,'p',names[r.product]+' · '+label(r)+' · '+translate(channels,r.channel)+((r.startsAt??r.startsAtEpochMs)?' · 生效 '+fmtDate(r.startsAt??r.startsAtEpochMs):'')+((r.endsAt??r.endsAtEpochMs)?' · 结束 '+fmtDate(r.endsAt??r.endsAtEpochMs):'')));
    const foot=flex(dialog);btn(foot,'取消',()=>dialog.close());btn(foot,'确认发布这些公告',async()=>{
      if(publishing||skip())return;publishing=true;dialog.close();batchView();
      await Promise.all(rows.map(async r=>{
        if(success.has(key(r)))return;
        try {
          // Re-read only this exact draft before every attempt. A timed-out
          // mutation may already have committed, and a draft may have changed
          // since the confirmation dialog was shown.
          const exact=await api('/api/admin/unified/announcements?'+new URLSearchParams({product:r.product,q:r.id,page:'1',pageSize:'10'}),{signal});
          const current=exact.items?.find(x=>x.product===r.product&&x.id===r.id);
          if(exact.partial||!current){r._result='无法核实当前草稿，未重复发布';return}
          if(['active','published','scheduled'].includes(current.status)){
            success.add(key(r));r._result='已确认当前已发布／生效，未重复操作';return;
          }
          if(current.status!=='draft'||current.updatedAt!==r.updatedAt||current.revision!==r.revision||current.title!==r.title||current.channel!==r.channel){
            r._result='草稿已变化，请取消选择并刷新后重新核对';return;
          }
          const id=encodeURIComponent(r.id);const isDrive=r.product==='drive';
          const result=await api(isDrive?'/api/admin/drive/announcements/'+id:'/api/admin/announcements/'+id+'/publish',{
            method:isDrive?'PATCH':'POST',headers:{'X-Tingyu-Product':r.product,'Content-Type':'application/json'},body:isDrive?'{"state":"published"}':'{}',signal});
          if(result?.distribution?.cloudflare==='failed'){r._result='草稿已保存，分发失败';return}
          success.add(key(r));r._result=result?.distribution?.cnb==='failed'?'已发布，镜像同步异常':'发布成功';
        }catch{r._result='发布未确认；请先核对产品记录再重试'}
      }));
      publishing=false;if(!skip())batchView();
    },'btn-primary');dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  }
  function facts(container,pairs){
    const dl=el(container,'dl');Object.assign(dl.style,{display:'grid',gridTemplateColumns:'auto minmax(0,1fr)',gap:'2px 12px',fontSize:'0.85em',margin:'8px 0'});
    for(const [k,v] of pairs){if(v==null||v==='')continue;el(dl,'dt',k,'muted');const dd=el(dl,'dd',v);dd.style.margin='0';dd.style.overflowWrap='anywhere'}
  }
  function paint(data){
    const per=data.products||{};const omissions=sources.filter(p=>!per[p]||!['ok','available','success'].includes(per[p].status));
    msg.textContent=data.partial||omissions.length?'部分数据不可用：'+(omissions.map(p=>names[p]+'（'+(per[p]?.status==='unsupported'?'未接入':'未能获取')+'）').join('、')||'请稍后重试')+'。下面仅显示已返回的记录。':'';
    if(releases){el(active,'h3','当前渠道版本');const grid=el(active,'div',null,'kpi-grid kpi-grid-2');for(const p of sources){const card=el(grid,'article',null,'kpi-card');tag(card,p);const ch=per[p]?.channels;
      if(!ch){el(card,'p','渠道状态未提供','muted');continue}
      for(const c of (p==='android'?['stable','private_beta','testing']:['stable','private_beta'])){const v=ch[c];el(card,'p',channels[c]+'：'+(v?[v.versionName,v.versionCode!=null?'('+v.versionCode+')':'',v.updateEnabled===false?' · 未启用更新':''].join(' '):'未提供'))}
    }}
    const rows=(data.items||[]).filter(r=>r&&sources.includes(r.product));
    if(!rows.length)el(list,'p',data.partial?'可用来源没有匹配记录。':'没有匹配记录。','muted');
    for(const r of rows){
      const row=el(list,'article');Object.assign(row.style,{borderBottom:'1px solid var(--line)',paddingBlock:'12px',overflowWrap:'anywhere'});
      const head=flex(row);tag(head,r.product);el(head,'strong',label(r));el(head,'span',translate(statuses,cards?(r.normalizedStatus||r.status):r.status),stateClass(cards?(r.normalizedStatus||r.status):r.status));
      if(releases)facts(row,[['版本号',r.versionCode],['渠道',translate(channels,r.channel)],['发布时间',r.publishedAt?fmtDate(r.publishedAt):'尚未发布'],['创建时间',fmtDate(r.createdAt)],['APK 大小',formatSize(r.apkSizeBytes)],['下载渠道',Array.isArray(r.downloadChannels)&&r.downloadChannels.length?r.downloadChannels.join('、'):'未提供'],['更新要求',typeof r.forceUpdate==='boolean'?(r.forceUpdate?'强制':'可选'):null]]);
      else if(ann)facts(row,[['发布范围',translate(channels,r.channel||r.scope)],['类型',translate(kinds,r.kind)],['更新时间',fmtDate(r.updatedAt)],['开始时间',(r.startsAt??r.startsAtEpochMs)?fmtDate(r.startsAt??r.startsAtEpochMs):null],['结束时间',(r.endsAt??r.endsAtEpochMs)?fmtDate(r.endsAt??r.endsAtEpochMs):null]]);
      else facts(row,[['权益类型',translate(kinds,r.kind)],['卡号提示',r.codeHint],['激活记录',r.activatedCount],['创建时间',fmtDate(r.createdAt)]]);
      if(ann&&r.body){const text=el(row,'p',String(r.body).slice(0,200)+(String(r.body).length>200?'…':''));text.style.whiteSpace='pre-wrap'}
      const detail=el(row,'details');el(detail,'summary','记录详情');if(ann&&r.body){const body=el(detail,'p',r.body);body.style.whiteSpace='pre-wrap'}
      facts(detail,[['记录编号',r.id],['原始状态',r.status],['原始类型',r.kind],['原始文件大小',releases&&r.apkSizeBytes!=null?Number(r.apkSizeBytes).toLocaleString('zh-CN')+' 字节':null]]);
      btn(detail,names[r.product]+' · 管理详情',()=>target(r.product,scopedId(r.product)));
      if(selectable(r)){const l=el(row,'label');const cb=el(l,'input');cb.type='checkbox';cb.checked=key(chosen.get(r.product)||{})===key(r);cb.disabled=publishing||success.has(key(r));l.append(doc.createTextNode(' 选择 '+names[r.product]+' 草稿'));cb.onchange=()=>{
        if(publishing)return;if(cb.checked)chosen.set(r.product,{...r});else chosen.delete(r.product);for(const other of list.querySelectorAll('input[type=checkbox]'))if(other!==cb&&other.dataset.source===r.product)other.checked=false;batchView()
      };cb.dataset.source=r.product}
    }
    const total=Number.isFinite(data.total)?data.total:null,n=Math.max(1,Math.ceil((total||0)/(data.pageSize||20)));
    const prev=btn(pager,'上一页',()=>load(page-1));prev.disabled=page<=1;
    el(pager,'span','第 '+page+' 页'+(total==null?'':' · '+(data.partial?'已获取 ':'共 ')+total+' 条'));
    const next=btn(pager,'下一页',()=>load(page+1));next.disabled=total==null?rows.length<(data.pageSize||20):page>=n;
  }
  async function load(p){
    if(skip())return;controller?.abort();controller=new AbortController();const gen=++cycle;page=p;list.replaceChildren();pager.replaceChildren();active.replaceChildren();msg.textContent='正在加载…';
    const params=new URLSearchParams({product,page:String(p),pageSize:'20',...applied});
    try{const data=await api('/api/admin/unified/'+module+'?'+params,{signal:controller.signal});if(!skip()&&gen===cycle)paint(data)}
    catch{if(!skip()&&gen===cycle){msg.textContent='暂时无法读取数据。';btn(pager,'重试',()=>load(p))}}
  }
  filters.onsubmit=e=>{e.preventDefault();const next={};for(const [k,f] of Object.entries(fields)){if(!f.value.trim())continue;
    if(f.type==='date'){const end=k==='to'||k==='until';next[k]=releases?String(Date.parse(f.value+'T00:00:00+08:00')+(end?86400000-1:0)):f.value}
    else next[k]=f.value.trim()}
    if((releases&&next.from&&next.to&&Number(next.from)>Number(next.to))||(!releases&&next.since&&next.until&&next.since>next.until)){msg.textContent='开始日期不能晚于结束日期。';return}
    applied=next;load(1)};
  await load(1);
}
