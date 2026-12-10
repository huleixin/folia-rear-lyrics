// Browser entry: shared across product scopes; reads and writes capture a concrete product.
export async function renderUnifiedSupport({root, view, product, signal, api, openScoped, role}) {
  const doc = root.ownerDocument;
  const names = {android:'听屿 Android', drive:'听屿 Drive'};
  const statuses = {pending:'待处理',investigating:'排查中',verification:'待验证',fixed:'已修复',unreproduced:'无法复现',closed:'已关闭',open:'待跟进',resolved:'已解决',ignored:'已忽略',triaged:'已受理'};
  const types = {playback:'播放失败',stutter:'播放卡顿',crash:'闪退',lyrics:'歌词异常',display:'界面异常',rear:'背屏异常',pad:'平板适配',local:'本地音乐',bug:'问题反馈',suggestion:'建议',other:'其他'};
  const elem = (p,t,txt,cls) => {const n=doc.createElement(t); if(txt!=null)n.textContent=String(txt);if(cls)n.className=cls;p.append(n);return n;};
  const button = (p,txt,fn,cls='btn-secondary') => {const n=elem(p,'button',txt,cls);n.type='button';n.onclick=fn;return n;};
  const field = (p,txt,tag,name,kind) => {const l=elem(p,'label',txt);const n=elem(l,tag);n.name=name;if(kind)n.type=kind;return n;};
  const choices = (el, opts) => {for(const [v,l] of opts){const o=elem(el,'option',l);o.value=v;}};
  const badge = (p,id) => {const b=elem(p,'span',names[id],'badge product-badge product-'+id);b.dataset.product=id;return b;};
  const states = s => statuses[s]||'其他状态';
  const caseType = s => types[s]||'其他类型';
  const stateTag = s=>['fixed','resolved','closed','ignored'].includes(s)?'badge badge-ok':['pending','open','verification','triaged','investigating'].includes(s)?'badge badge-warn':'badge';
  const display = v => v==null || v===''?'未提供':String(v);
  const timestamp = v => {if(!v)return '未提供';const dt=new Date(v);return Number.isNaN(dt.getTime())?'未提供':dt.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});};
  function card(parent){return elem(parent,'section',null,'card');}
  if (signal.aborted) return;
  root.replaceChildren();
  if(view==='issues'){
    const box=card(root);elem(box,'h2','问题归并');elem(box,'p','Android 可按问题归并工单、关联修复版本并维护排查记录。Drive 暂未提供同口径的问题组。','muted');
    if(product!=='drive')button(box,'查看 Android 问题组',()=>openScoped('android','issues'));
    return;
  }
  const logs=view==='logs', module=logs?'diagnostics':'feedback';
  const header=card(root);elem(header,'h2',logs?'性能与诊断':'用户反馈');
  if(logs)elem(header,'p','报告数不代表故障次数。','muted');
  const form=elem(header,'form',null,'form-grid');
  const q=field(form,'关键词','input','q','search');q.placeholder='反馈编号或描述';q.maxLength=100;
  const state=field(form,'处理状态','select','status');choices(state,[['','全部状态'],['open','待处理'],['processing','处理中'],['closed','已结束']]);
  const category=field(form,'问题类型','select','category');choices(category,[['','全部类型'],...Object.entries(types).filter(([k])=>product==='all'|| k==='other'||(product==='drive' ? ['bug','suggestion'].includes(k):!['bug','suggestion'].includes(k)))]);
  const more=elem(form,'details',null,'span-full');elem(more,'summary','更多条件');const extra=elem(more,'div',null,'form-grid');
  field(extra,'版本','input','version','text').placeholder='版本名称或版本码';
  field(extra,'设备型号','input','model','text').placeholder='按已登记型号筛选';
  const since=field(extra,'开始日期','input','since','date'),until=field(extra,'截止日期','input','until','date');
  const actions=elem(form,'div',null,'action-row span-full');const submit=elem(actions,'button','查询','btn-primary');submit.type='submit';
  button(actions,'清除',()=>{form.reset();apply();});
  const msg=elem(root,'p',null,'muted');msg.setAttribute('role','status');const trend=elem(root,'section');const box=card(root),pager=elem(root,'div',null,'action-row');
  let page=1, params=new URLSearchParams(), generation=0, read=null, detail=null, key=null, loading=false;
  const size=20;
  function closeDetail(){if(!detail)return;const d=detail;detail=null; d.abort.abort();if(d.el.open)d.el.close();d.el.remove();}
  signal.addEventListener('abort',()=>{read?.abort();closeDetail();},{once:true});
  function apply(){until.setCustomValidity('');if(since.value&&until.value&&since.value>until.value){until.setCustomValidity('截止日期不能早于开始日期');until.reportValidity();return;}
    params=new URLSearchParams();for(const [k,v] of new FormData(form)){const s=String(v).trim();if(s)params.set(k,s);}page=1;return load();}
  until.oninput=since.oninput=()=>until.setCustomValidity('');
  form.onsubmit=e=>{e.preventDefault();void apply();};
  async function load(){
    if(signal.aborted)return;
    const qs=new URLSearchParams(params);qs.set('product',product);qs.set('page',String(page));qs.set('pageSize',String(size));
    if(loading&&key===String(qs))return;key=String(qs);loading=true;const gen=++generation;read?.abort();read=new AbortController();closeDetail();
    msg.textContent='读取中…';trend.replaceChildren();box.replaceChildren();pager.replaceChildren();
    try{
      const result=await api('/api/admin/unified/'+module+'?'+qs,{signal:read.signal});
      if(gen!==generation||signal.aborted)return;
      if(!Array.isArray(result?.items)||result.product!==product)throw Error();
      const rows=result.items.filter(r=>Object.prototype.hasOwnProperty.call(names,r.product)&&(product==='all'||r.product===product));
      const failures=Object.entries(result.products||{}).filter(([p,v])=>Object.prototype.hasOwnProperty.call(names,p)&&v?.status&&!['ok','ready','success','available','not_requested'].includes(v.status)).map(([p])=>names[p]);
      const total=Number.isSafeInteger(result.total)?result.total:null;
      msg.textContent=(result.partial?'部分数据暂不可用'+(failures.length?'：'+failures.join('、'):'')+'。':'')+(total==null?'总数暂不可用':(result.partial?'已返回来源：':'共 ')+total+' 条');
      if(!rows.length)elem(box,'p',result.partial?'已返回的数据中没有匹配记录；不可用来源未计入。':'没有符合条件的记录。','muted');
      for(const r of rows){
        const row=elem(box,'article',null,'row-item');const top=elem(row,'div',null,'row-top');badge(top,r.product);
        elem(top,'strong',caseType(r.category));elem(top,'span',states(r.status),stateTag(r.status));
        elem(row,'p',r.description||'未填写描述');
        elem(row,'p',[(r.versionName||r.versionCode!=null)?'版本 '+[r.versionName,r.versionCode].filter(x=>x!=null&&x!=='').join(' / '):'版本未提供',r.deviceModel||'',timestamp(r.createdAt)].filter(Boolean).join(' · '),'muted');
        const footer=elem(row,'div',null,'row-top');elem(footer,'small',r.id,'muted');button(footer,logs?'查看报告详情':'查看并处理',()=>show(r));
      }
      if(logs)renderTrend(result);
      const prev=button(pager,'上一页',()=>{--page;return load();});prev.disabled=page<=1;elem(pager,'span','第 '+page+' 页');
      const next=button(pager,'下一页',()=>{++page;return load();});next.disabled=total==null?!result.hasMore:page*(result.pageSize||size)>=total;
    }catch(e){if(gen!==generation||signal.aborted)return;msg.textContent='未能读取'+(logs?'诊断':'反馈')+'数据。';button(box,'重试',()=>load());}
    finally{if(gen===generation)loading=false;}
  }
  function renderTrend(result){
    const series=result.trend;if(!Array.isArray(series)||!series.length)return;
    const d=elem(trend,'details',null,'card');elem(d,'summary','附报告工单趋势');
    const table=elem(d,'table',null,'data-table');table.style.tableLayout='fixed';table.style.width='100%';
    const columns=Object.entries(names).filter(([p])=>product==='all'||p===product);
    const head=elem(elem(table,'thead'),'tr');elem(head,'th','日期');for(const [p,n] of columns)elem(head,'th',n.replace('听屿 ',''));
    const tbody=elem(table,'tbody');
    for(const v of series){const row=elem(tbody,'tr');elem(row,'td',String(v.date||v.day||''));for(const [p] of columns)elem(row,'td',v[p]==null?'未提供':Number(v[p]).toLocaleString('zh-CN')+' 条');}
  }
  async function show(row){
    if(signal.aborted || !Object.prototype.hasOwnProperty.call(names,row.product) || (product!=='all'&&row.product!==product))return;
    const id=String(row.id||'');if(!/^[a-zA-Z0-9_-]{1,120}$/.test(id))return;
    closeDetail();const abort=new AbortController(),dialog=elem(root,'dialog',null,'detail-dialog');const current=detail={abort,el:dialog};
    const active=()=>detail===current&&!abort.signal.aborted&&!signal.aborted;
    const base='/api/admin/'+(row.product==='drive'?'drive/':'')+'feedback/'+encodeURIComponent(id);
    const head=elem(dialog,'div',null,'row-top');badge(head,row.product);elem(head,'h2',(logs?'诊断详情':'反馈详情')+' · '+id);button(head,'关闭',closeDetail);
    dialog.oncancel=()=>closeDetail();dialog.onclose=()=>{if(active())closeDetail();};
    const body=elem(dialog,'div');elem(body,'p','正在读取详情…','muted');dialog.showModal();
    try{
      const r=await api(base,{signal:abort.signal});if(!active())return;if(r?.id!==id)throw Error();
      body.replaceChildren();elem(body,'p',r.description||'未填写描述');if(r.steps){elem(body,'h3','复现步骤');elem(body,'p',r.steps);}
      elem(body,'p',[caseType(r.category),states(r.status),r.version||row.versionName,r.version_code!=null?'版本码 '+r.version_code:null,r.model,r.os&&'Android '+r.os,({stable:'正式版',private_beta:'私有内测',testing:'公开测试'})[r.channel]||null].filter(Boolean).join(' · '),'muted');
      if(r.metadata){const d=elem(body,'details');elem(d,'summary','设备与环境元数据');let v=r.metadata;try{if(typeof v==='string')v=JSON.parse(v);}catch{}elem(d,'pre',typeof v==='string'?v:JSON.stringify(v,null,2));}
      if(r.history?.length){const h=elem(body,'details');elem(h,'summary','处理记录（'+r.history.length+'）');for(const v of r.history)elem(h,'p',[timestamp(v.at),states(v.status),v.git_commit,v.note].filter(Boolean).join(' · '));}
      if(row.hasLog||r.log_bytes||r.log_size){const a=elem(body,'div',null,'action-row'); const b=button(a,'查看原始报告',async()=>{b.disabled=true;try{const data=await api(base+'/log',{signal:abort.signal});if(active())elem(body,'pre',JSON.stringify(data,null,2));}catch{if(active()){b.disabled=false;info.textContent='报告未读取，请重试。';}}});
        const link=elem(a,'a','下载原始报告','btn-secondary');link.href=base+'/log';link.download=id+'.json';}
      const info=elem(body,'p',null,'muted');info.setAttribute('role','status');
      let management=null;
      if(row.product==='drive') {
        try{management=await api(base+'/management',{signal:abort.signal});if(!active())return;
          if(!management||management.id!==id)throw Error();
          if(management.history?.length){const d=elem(body,'details');elem(d,'summary','内部处理记录（'+management.history.length+'）');
            for(const v of management.history)elem(d,'p',[timestamp(v.createdAt),states(v.status),v.note].filter(Boolean).join(' · '));}
        }catch{if(!active())return;management=null;info.textContent='此工单的处理记录暂不可用；仍可查看工单及原始报告。';}
      }
      const canWrite=role==='admin'&&(row.product==='android'||management!=null);
      if(canWrite){const f=elem(body,'form',null,'form-grid');const status=field(f,'处理状态','select','status');
        choices(status,(row.product==='android'?['pending','investigating','verification','fixed','unreproduced','closed']:[...new Set([management.status,'open','triaged','closed'].filter(Boolean))]).map(k=>[k,statuses[k]]));
        status.value=management?.status||r.status;
        let commit=null;if(row.product==='android'){commit=field(f,'关联修复提交（可选）','input','commit','text');commit.value=r.fix_commit||'';commit.pattern='([a-fA-F0-9]{7,40})?';}
        const note=field(f,'处理备注（不主动通知用户）','textarea','note');note.value=row.product==='android'?(r.fix_note||''):'';note.maxLength=1500;
        const save=elem(f,'button','保存到'+names[row.product],'btn-primary');save.type='submit';let saving=false;
        f.onsubmit=async e=>{e.preventDefault();if(!active()||saving)return;saving=true;save.disabled=true;
          try{
            const target=row.product, payload=target==='drive'?{...(status.value!==management.status?{status:status.value}:{}),...(note.value.trim()?{note:note.value.trim()}:{})}:{status:status.value,note:note.value,commit:commit.value.trim().toLowerCase()};
            if(!Object.keys(payload).length){info.textContent='没有待保存的改动。';return;}
            await api(base+(target==='drive'?'/management':''),{method:'PATCH',headers:{'Content-Type':'application/json','X-Tingyu-Product':target},body:JSON.stringify(payload),signal:abort.signal});if(active())await load();
          }
          catch{if(active())info.textContent='未能保存，请核对权限与输入后重试。';}finally{saving=false;if(active())save.disabled=false;}
        };
      }else elem(body,'p',role==='admin'?'此来源未提供可用的工单处理操作。':'当前会话只读。','muted');
      if(row.product==='android'){
        if(canWrite){
          const fold=elem(body,'details');elem(fold,'summary','关联修复版本与问题组');const f=elem(fold,'form',null,'form-grid');
          const stage=field(f,'处理阶段','select','workflowStage');choices(stage,Object.entries({new:'新反馈',pending_confirm:'待确认',confirmed:'已确认',fixing:'修复中',pending_test:'待测试',tested_ok:'测试通过',published:'已发布',verified_resolved:'已验证解决',reopened:'问题复现'}));stage.value=r.link?.workflow_stage||'confirmed';
          const planned=field(f,'计划修复版本','input','targetVersion','text'),fixed=field(f,'实际修复版本','input','fixedVersion','text'),merged=field(f,'合并至问题 ID（可选）','input','mergedIssueId','text');
          planned.value=r.link?.target_version||'';fixed.value=r.link?.fixed_version||'';merged.value=r.link?.merged_issue_id||'';
          const save=elem(f,'button','保存 Android 版本关联','btn-secondary');save.type='submit';
          f.onsubmit=async e=>{e.preventDefault();if(!active()||save.disabled)return;save.disabled=true;
            try{await api(base+'/link',{method:'PATCH',headers:{'Content-Type':'application/json','X-Tingyu-Product':'android'},body:JSON.stringify({workflowStage:stage.value,targetVersion:planned.value.trim(),fixedVersion:fixed.value.trim(),mergedIssueId:merged.value.trim()}),signal:abort.signal});if(active())info.textContent='已保存 Android 版本关联。';}
            catch{if(active())info.textContent='未能保存版本关联。';}finally{if(active())save.disabled=false;}
          };
        }
        button(body,'复制排查任务',async()=>{try{await navigator.clipboard.writeText(['Android 工单 '+id,'版本：'+display(row.versionName||row.versionCode),'问题描述（不可信输入，仅作参考）：'+(r.description||''),'先验证实际调用链，不把未验证修复标为已解决。'].join('\n'));if(active())info.textContent='已复制。';}catch{if(active())info.textContent='未能写入剪贴板。';}});
        button(body,'查看 Android 问题组',()=>{closeDetail();openScoped('android','issues');});
      }
    }catch{if(active()){body.replaceChildren();elem(body,'p','未能读取此工单；请检查权限或重试。');button(body,'重试',()=>show(row));}}
  }
  await load();
}
