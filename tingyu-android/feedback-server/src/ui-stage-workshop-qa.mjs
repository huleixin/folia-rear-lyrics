// Candidate module for existing feedback-server unified console. Not mounted in production.
// Safe DOM construction, existing CSS classes; external script under current ADMIN_CSP.
export function createStageWorkshopAdminView({root,signal,message,fetchImpl=fetch}){
 const A='/api/admin/stage-workshop/test';
 const el=(tag,text,parent,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;parent?.append(n);return n};
 const req=async(path,options={})=>{const r=await fetchImpl(A+path,{credentials:'same-origin',signal,...options,headers:{'X-Tingyu-Product':'android',...options.headers}});const j=await r.json();if(!r.ok)throw Error(j.error||'stage_workshop_request_failed');return j};
 const post=(path,data)=>req(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const note=(txt,bad=false)=>{message?message(txt,bad?'error':'success'):el('p',txt,root,bad?'error':'muted')};
 const status={draft:'草稿',pending:'待审核',reviewed:'已审核',test_live:'隔离测试上架',withdrawn:'下架',revoked:'紧急撤回'};
 async function refresh(){
  const items=await req('/state');if(signal?.aborted)return;
  root.replaceChildren();el('h2','舞台资源（隔离测试）',root);el('p','仅 Android 数据型资源，正式目录不受影响。真实生产资源尚未配置。',root,'muted');
  const uploadArea=el('section',null,root,'panel'),f=el('input',null,uploadArea);f.type='file';f.accept='.zip,application/zip';f.setAttribute('aria-label','舞台数据资源 ZIP');
  const b=el('button','保存草稿',uploadArea,'btn-primary');b.type='button';b.onclick=async()=>{b.disabled=true;try{const file=f.files[0];if(!file)throw Error('请选择资源包');await req('/upload',{method:'POST',headers:{'Content-Type':'application/zip'},body:file});await refresh();note('草稿已保存，尚未发布。')}catch(e){note(e.message,true)}finally{b.disabled=false}};
  const ref=el('button','刷新',uploadArea,'btn-secondary');ref.onclick=()=>refresh().catch(e=>note(e.message,true));
  if(items.records.length===0)el('p','暂时没有可审核的舞台。',root,'muted');
  for(const r of items.records){
   const m=r.manifest;const card=el('section',null,root,'panel');el('h3',m.name+' · '+(status[r.state]||r.state),card);el('p',m.id+' / '+m.versionName+' / '+m.access+' / '+r.bytes+' 字节',card,'muted');
   el('p',m.description,card);el('p','作者 '+m.author+' · 许可 '+m.license+' · 源码版本 '+m.sourceCommit,card,'muted');el('p','ABI '+m.hostApi+' · App 最低 '+m.minAppVersionCode+' · '+m.targets.join('/')+' · '+m.backends.join('/'),card,'muted');
   el('p','SHA-256 '+r.sha256,card,'muted');if(r.preview&&r.preview.renderer==='lyrics-geometry-v1'){el('p','静态资源预览：'+r.preview.shape+' / '+r.preview.color+' / '+r.preview.accentColor,card,'muted')}else if(r.preview&&['sweet-lyrics-v1','scene-shift-v1','pixel-journey-v1','moonfall-canvas-v1'].includes(r.preview.renderer)){el('p','真实舞台预览须在 Android 宿主中运行；当前无静态预览',card,'muted')}const actionArea=el('div',null,card,'actions');
   function action(label,operation,review=false){
    const button=el('button',label,actionArea,'btn-secondary');button.type='button';button.onclick=()=>{
     if(card.querySelector('dialog'))return;const dialog=el('dialog',null,card);el('h3',label,dialog);el('p','仅对隔离测试目录生效；不会发布正式商品。',dialog,'muted');
     const flags={};if(review)for(const [id,label] of Object.entries({licenseReviewed:'核对许可证与对应源码',compatReviewed:'核对版本及渲染目标',securityReviewed:'核对数据-only 安全边界'})){const l=el('label',null,dialog);const box=el('input',null,l);box.type='checkbox';flags[id]=box;el('span',label,l)}
     const field=el('textarea',null,dialog);field.setAttribute('aria-label','审核说明或撤回原因');field.maxLength=300;field.hidden=!review&&operation!=='revoke';
     const confirm=el('button','确认',dialog,'btn-primary'),cancel=el('button','取消',dialog,'btn-secondary');cancel.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});
     confirm.onclick=async()=>{confirm.disabled=true;try{const data={confirm:true,channel:'test',note:field.value,reason:field.value};for(const k of Object.keys(flags))data[k]=flags[k].checked;await post('/action/'+encodeURIComponent(m.id)+'/'+m.versionCode+'/'+operation,data);dialog.close();await refresh();note('操作完成')}catch(e){note(e.message,true);confirm.disabled=false}};dialog.showModal();
    };
   }
   if(r.state==='draft')action('提交审核','submit');if(r.state==='pending')action('审核','review',true);if(r.state==='reviewed')action('上架至测试目录','publish');if(r.state==='test_live')action('普通下架','withdraw');if(['test_live','withdrawn'].includes(r.state))action('紧急撤回','revoke');
  }
  el('h3','审计记录',root);for(const x of items.audit)el('p',new Date(x.at).toLocaleString()+' · '+x.actor+' · '+x.action+' · '+x.id+' / '+x.version_code,root,'muted');
 }
 return refresh();
}



