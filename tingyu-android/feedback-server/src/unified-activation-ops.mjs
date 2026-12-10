// Serialized into the existing owner console bundle. Do not interpolate operator text into HTML.
export async function renderActivationOps({root,signal,api,openScoped}) {
  const doc=root.ownerDocument, win=doc.defaultView, base='/api/admin/drive/activation-config';
  const el=(parent,tag,copy,cls)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(copy!=null)n.textContent=copy;parent.append(n);return n};
  const button=(parent,caption,fn,cls='btn-secondary')=>{const b=el(parent,'button',caption,cls);b.type='button';b.onclick=fn;return b};
  const bar=(p)=>el(p,'div',null,'ao-actions');
  const panel=(p,title,help)=>{const n=el(p,'section',null,'card ao-panel');el(n,'h3',title);if(help)el(n,'p',help,'muted');return n};
  const hint=(p,s)=>el(p,'p',s,'muted');
  const checked=(p,label,v,fn)=>{const l=el(p,'label',null,'ao-check'),n=el(l,'input');n.type='checkbox';n.checked=!!v;n.onchange=()=>fn(n.checked);el(l,'span',label);return n};
  const field=(p,label,key,v,fn,type='text',attrs={})=>{const l=el(p,'label',null,'ao-field');el(l,'span',label);const n=el(l,type==='textarea'?'textarea':'input');if(type!=='textarea')n.type=type;n.name=key;n.value=v??'';Object.assign(n,attrs);n.oninput=()=>{n.removeAttribute('aria-invalid');l.classList.remove('ao-field-error');l.querySelector('.ao-field-help-error')?.remove();fn(n.value)};return n};
  const clone=v=>JSON.parse(JSON.stringify(v));
  // Only non-secret display fields are rendered from records.
  
  const fmt=t=>t?new Date(t).toLocaleString('zh-CN',{hour12:false}):'—';
  const money=c=>Number.isInteger(c)?'¥'+(c/100).toFixed(2).replace(/0$/,'').replace(/\.0$/,''):'价格待填写';
  const providerHosts=new Set(['afdian.com','www.afdian.com','afdian.net','www.afdian.net','ifdian.net','www.ifdian.net']);
  function purchaseUrlError(s){
    if(typeof s!=='string'||!s.trim())return '尚未填写爱发电商品链接。';
    if(s.length>512)return '商品链接不能超过 512 字符。';
    if(/[\\\x00-\x1f\x7f]/.test(s))return '链接不能包含反斜杠或控制字符。';
    let u;try{u=new URL(s);}catch{return '商品链接格式无效，请粘贴完整的 https:// 商品地址。'}
    if(u.protocol!=='https:')return '仅支持 HTTPS 爱发电商品链接。';
    const authority=/^https:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(s)?.[1];
    if(!authority||/[<>:@]/.test(authority))return '商品链接不得包含账号凭据、自定义端口或无效主机地址。';
    if(!providerHosts.has(u.hostname))return '仅支持爱发电官方 afdian.com、afdian.net 或 ifdian.net 域名及其 www 地址。';
    if(u.username||u.password||u.port||u.hash)return '链接不得包含账号凭据、自定义端口或页面片段（#）。';
    if(u.pathname==='/')return '请填写具体商品地址，不使用平台首页。';
    return '';
  }
  const validHref=s=>!purchaseUrlError(s);
  const icons={music:'音乐',lyrics:'歌词',car:'车机',offline:'离线',settings:'设置',shield:'保障',star:'推荐',check:'勾选'};
  const styles=['车机横屏','车机竖屏','手机激活页'];
  let pair=await api(base), draft, dirty=false,busy=false, mode=0, tab=0, tick=0, page=1,status='', assets=[],events=[];
  if(signal.aborted)return;
  root.classList.add('activation-ops');const head=panel(root,'Drive · 激活与首发运营','只影响听屿 Drive 的激活展示和购买入口，不改变卡密、既有授权或爱发电商品。');
  const version=hint(head,''),tabs=bar(head),msg=el(head,'p','', 'ao-message');msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
  const body=el(root,'div',null,'ao-body');let actionMsg=null,phase='idle',lastError=null;const report=(s,error=false)=>{if(!signal.aborted){msg.textContent=actionMsg?'':s;msg.dataset.error=String(error);if(actionMsg){actionMsg.textContent=s;actionMsg.dataset.error=String(error)}}};
  const expectPair=v=>{if(!v?.draft||!Number.isInteger(v.draft.revision)||!v.published||!Number.isInteger(v.published.revision))throw Error('配置数据不完整，请刷新后重试。');return v};
  function adopt(v){pair=expectPair(v);draft={contactEnabled:false,contactQQ:'',contactQrImage:null,contactNote:'',...clone(pair.draft)};dirty=false}
  adopt(pair);
  const controls=['活动配置','扫码与兑换记录','配置操作记录'].map((title,i)=>button(tabs,title,()=>{if(busy)return;tab=i;draw()}));
  function versionText(){version.textContent='已发布版本 '+pair.published.revision+' · 草稿版本 '+pair.draft.revision+(dirty?' · 有未保存修改':'')}
  // Draft/public revisions are authoritative; revision 0 is the synthetic default.
  const pendingPublish=()=>pair.draft.revision>0&&pair.draft.revision!==pair.published.revision;
  const statusLine=()=>phase==='saving'?'正在保存草稿…':phase==='publishing'?'正在发布…':phase==='failure'?(dirty?'保存失败，修改仍留在当前页。':'操作失败，请核对服务器状态后重试。'):dirty?'有未保存修改，请先保存草稿。':pendingPublish()?'草稿已保存，等待发布。':pair.published.revision>0?'已发布，当前草稿与发布版一致。':'当前为服务端默认配置，尚无已保存草稿。';
  let preview=null,publishButton=null,saveButton=null,purchase=null,link=null,phaseText=null;
  function touch(){dirty=true;lastError=null;phase='idle';refreshButtons();if(preview)drawPreview();report('有未保存修改，保存后的草稿才可以发布。')}
  const mutate=(key,val)=>{draft[key]=val;touch()};
  const byOrder=xs=>(xs||[]).slice().sort((a,b)=>Number(a.order||0)-Number(b.order||0));
  const imageId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
  function previewImage(p,x){if(!imageId(x.id))return;const n=el(p,'img');n.alt=x.alt||'宣传图';n.src=base+'/images/'+encodeURIComponent(x.id);n.loading='lazy';n.onerror=()=>{n.hidden=true;hint(p,'图片预览暂不可用')}}
  const qqValid=v=>/^[1-9]\d{4,11}$/.test(v);
  const hasContact=()=>draft.contactEnabled&&(qqValid(draft.contactQQ)||draft.contactQrImage?.visible&&imageId(draft.contactQrImage.id));
  function drawPreview(){
    preview.replaceChildren();preview.dataset.mode=String(mode);
    const shell=el(preview,'div',null,'ao-device');const text=el(shell,'div',null,'ao-copy');
    el(text,'small',draft.productName);el(text,'h3',draft.title||'音乐，随行。');hint(text,draft.subtitle);
    if(draft.showActivityLabel&&draft.activityLabel)el(text,'span',draft.activityLabel,'badge');el(text,'strong',money(draft.launchPriceCents),'ao-price');
    hint(text,draft.entitlementText);hint(text,'单设备授权 · 无需订阅');
    if(mode===2){
      for(const x of byOrder(draft.images).filter(x=>x.visible))previewImage(text,x);
      for(const x of byOrder(draft.features).filter(x=>x.visible))el(text,'p',(icons[x.icon]?icons[x.icon]+' · ':'')+x.name);
      if(draft.purchaseEnabled&&validHref(draft.purchaseUrl))el(text,'span',money(draft.launchPriceCents)+' · '+(draft.purchaseButtonText||'购买并激活'),'ao-cta');
      el(text,'span',draft.redeemButtonText||'已有卡密，立即兑换','ao-cta');
      hint(text,draft.redeemHelp);
    }else{
      const qr=el(shell,'div',null,'ao-qr-preview');el(qr,'span','设备二维码区域');hint(qr,'仅预览，不生成会话');hint(text,'也可以在车机手动输入卡密');
    }
    if(hasContact()){
      const contact=el(text,'div',null,'ao-contact-preview');el(contact,'strong','联系开发者');
      if(qqValid(draft.contactQQ))hint(contact,'QQ：'+draft.contactQQ);
      if(draft.contactQrImage?.visible)previewImage(contact,{...draft.contactQrImage,alt:'开发者 QQ 联系二维码'});
      if(draft.contactNote)hint(contact,draft.contactNote);
    }
  }
  function refreshButtons(){controls.forEach((b,i)=>{b.disabled=busy;b.setAttribute('aria-pressed',String(tab===i))});versionText();
    if(phaseText)phaseText.textContent=statusLine();
    if(saveButton){saveButton.disabled=busy;saveButton.textContent=phase==='saving'?'正在保存…':'保存草稿'}
    if(publishButton){publishButton.disabled=busy||dirty||!pendingPublish();publishButton.textContent=phase==='publishing'?'正在发布…':'发布已保存草稿';publishButton.title=dirty?'请先保存草稿':pendingPublish()?'发布需要确认':'当前没有待发布的草稿'}
  }
  const errorText=e=>e?.code==='invalid_purchase_url'?'爱发电商品链接无效，请核对链接格式及商品地址。':e?.code==='purchase_url_required'?'开放购买入口需要有效爱发电商品链接。':e?.code==='invalid_contact_qq'?'QQ 号码格式错误。':e?.code==='invalid_contact_qr'?'联系二维码无效、不可读或未通过校验。':['invalid_image','invalid_image_reference'].includes(e?.code)?'图片素材已删除、缺失或用途不符。请重新选择对应图片后保存。':e?.code==='invalid_config'?'运营配置存在不符合要求的内容，请核对下方定位字段。':e?.code==='purchase_verification_required'?'开启购买功能前必须核实真实商品、售价和发码流程。':e?.status===401?'登录已过期，重新登录后请核对已保存草稿。':e?.status===409?'草稿版本已变化或素材仍被引用。请重新读取后核对，未覆盖其他人的改动。':e?.status===403?'当前会话没有 Drive 运营管理权限。':e?.status===413?'图片过大，请选择 2 MiB 以内的图片。':e?.status===400?'字段、链接或图片未通过服务端校验，请核对后再试。':e?.status>=500?'Drive 服务暂时不可用，请稍后重试。':e?.message||'操作失败，请重试。';
  function focusField(fieldName,message){
    if(!fieldName)return;const alias={launchPriceCents:'price',purchaseUrl:'purchaseUrl',contactQQ:'contactQQ',contactQrImage:'contactQrImage',images:'imageAlt',features:'featureName'};
    const head=fieldName.split(/[.\[]/)[0],name=alias[head]||head;
    const input=[...body.querySelectorAll('input,textarea,select')].find(n=>n.name===name);
    if(input){input.setAttribute('aria-invalid','true');const label=input.closest('label');label?.classList.add('ao-field-error');if(label){label.querySelector('.ao-field-help-error')?.remove();el(label,'small',message,'ao-field-help-error')}input.scrollIntoView({block:'center',behavior:'auto'});input.focus({preventScroll:true})}else{const section=[...body.querySelectorAll('[data-ops-field]')].find(n=>n.dataset.opsField===head);if(section){section.classList.add('ao-field-error');section.querySelector('.ao-field-help-error')?.remove();el(section,'small',message,'ao-field-help-error');section.scrollIntoView({block:'center',behavior:'auto'});section.querySelector('button')?.focus({preventScroll:true})}}
  }
  async function run(fn,operation='idle'){if(busy||signal.aborted)return;busy=true;phase=operation;lastError=null;body.inert=true;refreshButtons();if(operation==='saving'||operation==='publishing')report(statusLine());
    try{await fn();phase='idle'}catch(e){if(!signal.aborted){lastError=e;phase='failure';report(errorText(e),true)}}finally{busy=false;body.inert=false;if(!signal.aborted){refreshButtons();if(lastError){const fallback={invalid_purchase_url:'purchaseUrl',purchase_url_required:'purchaseUrl',invalid_contact_qq:'contactQQ',invalid_image:'images',invalid_contact_qr:'contactQrImage'};focusField(lastError.field||fallback[lastError.code],errorText(lastError))}}}}
  async function confirmAction(title,copy,needsCheck){
    const d=el(head,'dialog',null,'ao-confirm');d.setAttribute('aria-label',title);el(d,'h3',title);hint(d,copy);let ok=!needsCheck;
    if(needsCheck)checked(d,'我已实际核对专属商品、售价及购买后发码流程。',false,v=>{ok=v;yes.disabled=!ok});
    const buttons=bar(d);let result=false;
    button(buttons,'取消',()=>d.close());const yes=button(buttons,'确认',()=>{if(ok){result=true;d.close()}},'btn-primary');yes.disabled=!ok;
    return new Promise(resolve=>{let done=false;const close=()=>{if(done)return;done=true;signal.removeEventListener('abort',close);d.remove();resolve(result&&!signal.aborted)};d.addEventListener('close',close,{once:true});signal.addEventListener('abort',close,{once:true});d.showModal()});
  }
  const rules={productName:[60,false,'商品名称'],title:[100,false,'主标题'],subtitle:[240,true,'副标题'],activityLabel:[40,true,'活动标签'],entitlementText:[200,false,'授权说明'],purchaseButtonText:[30,true,'购买按钮文案'],redeemButtonText:[30,false,'兑换入口文案'],redeemHelp:[400,true,'卡密兑换说明'],successText:[400,true,'激活成功提示'],helpText:[500,true,'售后说明'],supportContact:[240,true,'售后联系方式'],notice:[300,true,'补充说明'],contactNote:[240,true,'联系说明']};
  function invalid(field,message){const e=Error(message);e.field=field;throw e}
  function validate(){
    body.querySelectorAll('[aria-invalid=true]').forEach(n=>n.removeAttribute('aria-invalid'));body.querySelectorAll('.ao-field-error').forEach(n=>n.classList.remove('ao-field-error'));body.querySelectorAll('.ao-field-help-error').forEach(n=>n.remove());
    for(const [key,[max,optional,label]] of Object.entries(rules)){
      const v=draft[key];if(typeof v!=='string'||v.length>max||/[<>\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)||(!optional&&!v.trim()))invalid(key,label+'：'+(!optional&&!String(v||'').trim()?'不能为空。':'不能超过 '+max+' 字或包含特殊控制字符。'));
    }
    if(!Number.isSafeInteger(draft.launchPriceCents)||draft.launchPriceCents<=0||draft.launchPriceCents>999999)invalid('price','展示售价必须在 0.01 至 9999.99 元之间，最多两位小数。');
    if(!Number.isInteger(draft.sessionTtlMinutes)||draft.sessionTtlMinutes<5||draft.sessionTtlMinutes>120)invalid('sessionTtlMinutes','二维码有效期须为 5 至 120 分钟。');
    if(draft.purchaseUrl){const reason=purchaseUrlError(draft.purchaseUrl);if(reason)invalid('purchaseUrl',reason);}
    if(draft.purchaseEnabled&&!validHref(draft.purchaseUrl))invalid('purchaseUrl','开放购买入口需要填写有效的爱发电专属商品链接；也可以先关闭入口并保存草稿。');
    if(draft.features.length>12||draft.features.some(x=>!x.name.trim()||x.name.length>80||/[<>]/.test(x.name)||!icons[x.icon]))invalid('featureName','请填写权益名称（最多80字）及合法图标，或移除空白权益。');
    if(draft.steps.length>8||draft.steps.some(x=>x.length>160||/[<>]/.test(x)))invalid('steps','激活步骤最多 8 条，每条不超过160字。');
    if(draft.images.length>6||draft.images.some(x=>String(x.alt||'').length>120||/[<>]/.test(x.alt||'')))invalid('imageAlt','最多配置 6 张宣传图，每张说明最多120字。');
    if(draft.contactEnabled&&draft.contactQQ&&!qqValid(draft.contactQQ))invalid('contactQQ','QQ 号码应为 5 至 12 位数字，或留空。');
  }
  function cleanPrice(x){if(!/^\d+(\.\d{1,2})?$/.test(x))return null;const [a,b='']=x.split('.');return Number(a)*100+Number(b.padEnd(2,'0'))}
  function basic(){
    const p=panel(body,'商品与价格','展示售价不会自动修改爱发电实际价格。不得添加虚构原价、折扣或销量。');
    const g=el(p,'div',null,'ao-grid');
    const f=(area,k,t,type='text',attrs={})=>field(area,t+(rules[k]?.[1]?'（可选）':''),k,draft[k],v=>mutate(k,v),type,{...(rules[k]?{maxLength:rules[k][0]}:{}),...attrs});
    f(g,'productName','商品名称');field(g,'展示售价（元）','price',draft.launchPriceCents!=null?(draft.launchPriceCents/100).toFixed(2):'',v=>mutate('launchPriceCents',cleanPrice(v)),'text',{inputMode:'decimal'});
    f(g,'activityLabel','活动标签');f(g,'entitlementText','授权说明');checked(p,'显示首发活动标签',draft.showActivityLabel,v=>mutate('showActivityLabel',v));
    // Link and enable switch are separate persistent draft fields. Never auto-toggle or silently clear the user's input.
    const status=hint(p,'');status.setAttribute('aria-live','polite');
    function purchaseHint(){
      const reason=draft.purchaseUrl?purchaseUrlError(draft.purchaseUrl):'';
      status.textContent=reason?reason+(draft.purchaseEnabled?' 请修正链接后保存，开关选择不会被自动改动。':' 关闭购买也需填写合法链接，或主动清空后保存。'):draft.purchaseUrl?(draft.purchaseEnabled?'链接格式有效，发布前还需核实真实商品、售价及发码。':'链接已填写；关闭购买入口也可保存该链接。'):(draft.purchaseEnabled?'开放购买前，请填写有效商品链接。':'当前无商品链接，购买入口关闭，已有卡密照常兑换。');
      status.classList.toggle('ao-field-error',!!reason);
    }
    link=field(p,'爱发电车机专属商品链接','purchaseUrl',draft.purchaseUrl,v=>{draft.purchaseUrl=v.trim();touch();purchaseHint()},'url');
    purchase=checked(p,'开放购买入口',draft.purchaseEnabled,v=>{mutate('purchaseEnabled',v);purchaseHint()});
    purchaseHint();
    hint(p,'链接和购买入口独立保存。关闭入口只隐藏购买按钮；清空链接并保存才会删除链接。官网、车机与购买页仅使用已正式发布的配置。已有卡密始终可兑换。');
    const p2=panel(body,'宣传内容','车机与手机读取同一份已发布配置。');const grid=el(p2,'div',null,'ao-grid');
    for(const [k,t] of [['title','主标题'],['subtitle','副标题'],['purchaseButtonText','购买按钮文案'],['redeemButtonText','兑换入口文案'],['redeemHelp','卡密兑换说明'],['successText','激活成功提示'],['helpText','售后说明'],['supportContact','售后联系方式'],['notice','补充说明']])f(grid,k,t);
    field(grid,'二维码有效期（分钟）','sessionTtlMinutes',draft.sessionTtlMinutes,v=>mutate('sessionTtlMinutes',Number(v)),'number',{min:'5',max:'120',step:'1'});
    field(p2,'激活步骤（每行一条）','steps',(draft.steps||[]).join('\n'),v=>mutate('steps',v.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)),'textarea');
    const p3=panel(body,'产品权益','调整顺序后按列表顺序展示。');const list=el(p3,'div');draft.features=byOrder(draft.features);
    function renderFeatures(){list.replaceChildren();draft.features.forEach((x,i)=>{const r=el(list,'div',null,'ao-row');const l=el(r,'label','权益图标','ao-field'),sel=el(l,'select');for(const [k,t] of Object.entries(icons)){const o=el(sel,'option',t);o.value=k}sel.value=x.icon;sel.onchange=()=>{x.icon=sel.value;touch()};field(r,'权益名称','featureName',x.name,v=>{x.name=v;touch()});
      checked(r,'显示',x.visible,v=>{x.visible=v;touch()});const a=bar(r);
      const move=(delta)=>{const j=i+delta;[draft.features[j],draft.features[i]]=[x,draft.features[j]];draft.features.forEach((e,n)=>e.order=n);touch();renderFeatures()};
      button(a,'上移',()=>move(-1)).disabled=i===0;button(a,'下移',()=>move(1)).disabled=i===draft.features.length-1;
      button(a,'移除',()=>{draft.features.splice(i,1);touch();renderFeatures()});})}
    renderFeatures();button(p3,'添加权益',()=>{if(draft.features.length>=12)return report('最多编辑 12 项权益。');draft.features.push({id:'f-'+win.crypto.randomUUID(),name:'',icon:'music',visible:true,order:draft.features.length});touch();renderFeatures()});
  }

  function pictures(){
    const p=panel(body,'宣传图片','支持 PNG、JPEG、WebP，单张最多 2 MiB，边长不超过 4096 像素、总像素不超过 1200 万。最多使用 6 张；无图时不留占位。');
    p.dataset.opsField='images';const rows=el(p,'div');let replace=null;
    const picker=el(p,'input');picker.type='file';picker.accept='image/png,image/jpeg,image/webp';picker.hidden=true;
    const pick=(id=null)=>{replace=id;picker.value='';picker.click()};
    picker.onchange=()=>{const file=picker.files?.[0];if(!file)return;run(async()=>{
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>2097152)throw Error('请选择 2 MiB 以内的 PNG、JPEG 或 WebP 图片。');
      if(!replace&&draft.images.length>=6)throw Error('最多使用 6 张，请先移除或选择替换。');
      const x=await api(base+'/images',{method:'POST',headers:{'Content-Type':file.type},body:file});
      if(signal.aborted)return;if(!imageId(x.id))throw Error('服务器未返回有效素材编号。');
      const i=draft.images.findIndex(v=>v.id===replace);if(i>=0)draft.images[i]={...x,alt:draft.images[i].alt,visible:draft.images[i].visible,order:i};
      else draft.images.push({...x,order:draft.images.length,visible:true});
      touch();renderImages();report('图片已上传。请保存草稿，发布后才会对用户生效。');
    })};
    function renderImages(){rows.replaceChildren();if(!draft.images.length)hint(rows,'当前未配置宣传图。');draft.images.forEach((x,i)=>{
      const r=el(rows,'div',null,'ao-row');const thumb=el(r,'div',null,'ao-thumb');previewImage(thumb,x);
      field(r,'图片说明','imageAlt',x.alt,v=>{x.alt=v;touch()},'text',{maxLength:120});checked(r,'显示图片',x.visible,v=>{x.visible=v;touch()});
      const a=bar(r);button(a,'替换',()=>pick(x.id));button(a,'从草稿移除',()=>{draft.images.splice(i,1);draft.images.forEach((v,j)=>v.order=j);touch();renderImages()})
    })}
    renderImages();button(p,'上传宣传图片',()=>pick());
    const library=el(p,'div');button(p,'管理已上传素材',()=>run(async()=>{assets=((await api(base+'/images')).items||[]).filter(x=>!x.purpose||x.purpose==='marketing');if(signal.aborted)return;library.replaceChildren();if(!assets.length)hint(library,'暂无已上传素材。');for(const x of assets){
      if(!imageId(x.id))continue;const r=el(library,'div',null,'ao-row'),t=el(r,'div',null,'ao-thumb');previewImage(t,x);el(r,'span',[x.contentType,x.width&&x.height?x.width+' × '+x.height:'',x.sizeBytes?Math.ceil(x.sizeBytes/1024)+' KiB':''].filter(Boolean).join(' · '));
      const inDraft=draft.images.some(a=>a.id===x.id),saved=pair.draft.images?.some(a=>a.id===x.id),live=pair.published.images?.some(a=>a.id===x.id);
      button(r,inDraft?'草稿已使用':'加入草稿',()=>{if(draft.images.some(a=>a.id===x.id)||draft.images.length>=6)return report('不能重复添加或超过 6 张。');draft.images.push({id:x.id,url:x.url,alt:x.alt||'',visible:true,order:draft.images.length});touch();renderImages();library.replaceChildren()}).disabled=inDraft;
      button(r,live?'发布版正在使用':'永久删除素材',()=>run(async()=>{if(!await confirmAction('永久删除未使用的素材？','操作将从存储中移除这张图片；发布版本与已保存草稿引用中的素材不能删除。',false))return;
        await api(base+'/images/'+encodeURIComponent(x.id),{method:'DELETE',body:JSON.stringify({expectedRevision:pair.draft.revision,confirm:true})});if(!signal.aborted){r.remove();report('未使用的素材已删除。')}}),'btn-danger').disabled=inDraft||saved||live;
    }}));
  }
  function developerContact(){
    const p=panel(body,'联系开发者','车机和手机激活页面共用此配置。可只填 QQ 号、只上传 QQ 联系二维码，或同时使用；开关关闭或两者均空时不显示入口。请勿上传车机临时激活码、支付码或个人凭据。关闭该入口时，无效 QQ 号码在保存后将被清除。');
    checked(p,'显示联系开发者入口',draft.contactEnabled,v=>mutate('contactEnabled',v));
    const g=el(p,'div',null,'ao-grid');
    field(g,'QQ 号码','contactQQ',draft.contactQQ,v=>mutate('contactQQ',v.trim()),'text',{maxLength:12,inputMode:'numeric',autocomplete:'off'});
    field(g,'联系说明（可选）','contactNote',draft.contactNote,v=>mutate('contactNote',v),'textarea',{maxLength:240});
    const q=el(p,'div',null,'ao-contact-assets');q.dataset.opsField='contactQrImage';
    const picker=el(p,'input');picker.type='file';picker.accept='image/png,image/jpeg';picker.hidden=true;
    function pick(){picker.value='';picker.click()}
    picker.onchange=()=>{const file=picker.files?.[0];if(!file)return;run(async()=>{
      if(!['image/png','image/jpeg'].includes(file.type)||!file.size||file.size>1048576)throw Error('请选择 1 MiB 以内的 PNG 或 JPEG 联系二维码。');
      let x;try{x=await api(base+'/contact-qr',{method:'POST',headers:{'Content-Type':file.type},body:file})}catch(e){if(e?.status===400||e?.status===422)throw Error('联系二维码校验失败。请确认图片尺寸与格式正确、二维码清晰可扫描，且不是车机激活二维码。');if(e?.status===413)throw Error('联系二维码图片过大，请选择 1 MiB 以内的图片。');throw e}
      if(signal.aborted)return;if(!imageId(x.id))throw Error('服务器未返回有效二维码素材编号。');
      mutate('contactQrImage',{id:x.id,url:x.url,alt:'开发者 QQ 联系二维码',visible:true,order:0});
      drawQr();library.replaceChildren();report('QQ 联系二维码已上传。请核对预览，保存草稿并发布后才会对用户生效。');
    })};
    function drawQr(){q.replaceChildren();const x=draft.contactQrImage;
      if(x){const t=el(q,'div',null,'ao-qr-thumb');previewImage(t,{...x,alt:'开发者 QQ 联系二维码'});checked(q,'显示 QQ 联系二维码',x.visible,v=>{x.visible=v;touch()})}
      else hint(q,'尚未配置 QQ 联系二维码。');
      const a=bar(q);button(a,x?'替换 QQ 联系二维码':'上传 QQ 联系二维码',pick);
      if(x)button(a,'从草稿移除 QQ 二维码',()=>{mutate('contactQrImage',null);drawQr();library.replaceChildren()});
    }
    hint(p,'支持 PNG/JPEG，最多 1 MiB，边长 64–1536 像素；请上传清晰、可扫码的 QQ 名片二维码。移除不会立即影响已发布版本。');drawQr();
    const library=el(p,'div');button(p,'管理已上传的 QQ 二维码',()=>run(async()=>{
      const items=((await api(base+'/images')).items||[]).filter(x=>x.purpose==='contact-qr');
      if(signal.aborted)return;library.replaceChildren();if(!items.length)hint(library,'没有已上传的 QQ 二维码素材。');
      for(const x of items){
        if(!imageId(x.id))continue;
        const r=el(library,'div',null,'ao-row'),t=el(r,'div',null,'ao-qr-thumb');previewImage(t,{...x,alt:'开发者 QQ 联系二维码'});el(r,'span',[x.width&&x.height?x.width+' × '+x.height:'',x.sizeBytes?Math.ceil(x.sizeBytes/1024)+' KiB':''].filter(Boolean).join(' · '));
        const active=draft.contactQrImage?.id===x.id,saved=pair.draft.contactQrImage?.id===x.id,live=pair.published.contactQrImage?.id===x.id;
        button(r,active?'草稿已使用':'设为联系二维码',()=>{mutate('contactQrImage',{id:x.id,url:x.url,alt:'开发者 QQ 联系二维码',visible:true,order:0});drawQr();library.replaceChildren()}).disabled=active;
        button(r,live?'发布版正在使用':'永久删除二维码素材',()=>run(async()=>{if(!await confirmAction('永久删除未使用的二维码素材？','已发布和已保存草稿使用中的二维码不能删除。',false))return;
          await api(base+'/images/'+encodeURIComponent(x.id),{method:'DELETE',body:JSON.stringify({expectedRevision:pair.draft.revision,confirm:true})});if(!signal.aborted){r.remove();report('未使用的联系二维码素材已删除。')}}),'btn-danger').disabled=active||saved||live;
      }
    }));
  }
  function editor(){
    basic();developerContact();pictures();const p=panel(body,'配置预览','当前编辑内容的排版示意。预览不触发购买、兑换或设备授权。');
    const b=bar(p);const tabs=styles.map((v,i)=>button(b,v,()=>{mode=i;tabs.forEach((x,j)=>x.setAttribute('aria-pressed',String(j===i)));drawPreview()}));tabs[mode].setAttribute('aria-pressed','true');
    preview=el(p,'div',null,'ao-preview');drawPreview();
    const op=panel(body,'保存与发布','保存草稿不会改变线上内容。发布后，手机和车机将按缓存策略取得同一份新配置。');
    phaseText=hint(op,statusLine());phaseText.className='ao-phase';phaseText.setAttribute('aria-live','polite');
    actionMsg=el(op,'p','', 'ao-message ao-action-message');actionMsg.setAttribute('role','status');actionMsg.setAttribute('aria-live','polite');
    const actions=bar(op);
    saveButton=button(actions,'保存草稿',()=>run(async()=>{validate();if(!dirty&&pair.draft.revision>0){report('草稿已保存，无新修改。');return}
      const expected=pair.draft.revision;const v=expectPair(await api(base,{method:'PATCH',body:JSON.stringify({expectedRevision:expected,config:draft})}));if(signal.aborted)return;if(v.draft.revision<=expected)throw Error('保存结果未确认，请重新读取服务器配置后核对。');adopt(v);phase='idle';draw();report('草稿已保存，线上版本未改变。')},'saving'));
    publishButton=button(actions,'发布已保存草稿',()=>run(async()=>{if(dirty||!pendingPublish())throw Error('请先保存新草稿。');validate();
      const purchaseOn=!!draft.purchaseEnabled;
      if(!await confirmAction('发布 Drive 激活配置？','将发布已保存的草稿 '+pair.draft.revision+'。展示售价 '+money(draft.launchPriceCents)+'；联系开发者入口'+(hasContact()?'将显示。':'将隐藏。')+'购买入口'+(purchaseOn?'将开放。商品地址：'+draft.purchaseUrl:'保持关闭。'),purchaseOn))return;
      const expected=pair.draft.revision;const v=expectPair(await api(base+'/publish',{method:'POST',body:JSON.stringify({expectedRevision:expected,confirm:true,...(purchaseOn?{purchaseVerified:true}:{})})}));
      if(signal.aborted)return;if(v.published.revision!==expected)throw Error('发布结果未确认，请重新读取服务器配置后核对。');adopt(v);phase='idle';draw();report('新配置已发布。')
    },'publishing'),'btn-primary');refreshButtons();
    button(actions,'重新读取服务器配置',()=>run(async()=>{if(dirty&&!await confirmAction('放弃尚未保存的编辑？','已保存的草稿不会受影响。',false))return;const v=await api(base);if(signal.aborted)return;adopt(v);draw();report('已读取最新草稿及发布状态。')}));
  }
  const statuses={pending:'等待兑换',activated:'已兑换，等待车机同步',synced:'车机已同步',cancelled:'已取消',expired:'已过期'};
  const listOpts=(p,v,choices,onChange)=>{const label=el(p,'label','状态 ');const select=el(label,'select');for(const [value,title] of choices){const n=el(select,'option',title);n.value=value}select.value=v;select.onchange=()=>onChange(select.value)};
  async function sessions(ticket){
    const p=panel(body,'扫码与兑换记录','只显示脱敏会话与设备绑定状态，不显示扫码凭据、授权凭证或完整卡密。');
    const actions=bar(p);button(actions,'设备授权与人工解绑 / 换绑',()=>openScoped('drive','devices'));
    button(actions,'卡密及授权记录',()=>openScoped('drive','licenses'));
    listOpts(actions,status,[['','全部状态'],...Object.entries(statuses)],v=>{status=v;page=1;draw()});
    const q=new URLSearchParams({limit:'20',page:String(page)});if(status)q.set('status',status);
    const res=await api('/api/admin/drive/activation-sessions?'+q);if(signal.aborted||ticket!==tick)return;
    const list=el(p,'div');if(!res.items?.length)hint(list,'没有符合条件的扫码或兑换记录。');
    for(const x of res.items||[]){const r=el(list,'div',null,'ao-session');el(r,'strong','设备配对号 '+(x.pairingCode||'未提供'));el(r,'span',statuses[x.status]||'状态未识别','badge');hint(r,'创建 '+fmt(x.createdAt)+' · 过期 '+fmt(x.expiresAt));if(x.redeemedAt||x.syncedAt||x.cancelledAt)hint(r,[x.redeemedAt?'兑换 '+fmt(x.redeemedAt):'',x.syncedAt?'同步 '+fmt(x.syncedAt):'',x.cancelledAt?'取消 '+fmt(x.cancelledAt):''].filter(Boolean).join(' · '));if(x.licenseHint)hint(r,'卡密尾号 '+String(x.licenseHint).slice(-4));}
    const n=bar(p);button(n,'上一页',()=>{page--;draw()}).disabled=page<=1;el(n,'span','第 '+page+' 页 · 共 '+res.total+' 条');button(n,'下一页',()=>{page++;draw()}).disabled=page*20>=res.total;
  }
  async function audit(ticket){const p=panel(body,'配置操作记录','最近的草稿、发布及素材操作，不包含卡密和设备凭据。');const res=await api(base+'/audit');if(signal.aborted||ticket!==tick)return;events=res.items||[];if(!events.length)hint(p,'暂无配置操作记录。');for(const x of events){const n=el(p,'div',null,'ao-session');el(n,'strong',({draft:'保存草稿',publish:'发布配置',image_upload:'上传素材',image_delete:'删除素材'})[x.action]||'配置操作');hint(n,fmt(x.createdAt)+(Number.isInteger(x.revision)?' · 版本 '+x.revision:''))}}
  function draw(){if(signal.aborted)return;const ticket=++tick;preview=publishButton=saveButton=phaseText=actionMsg=null;body.replaceChildren();refreshButtons();
    if(tab===0){editor();return}const pending=tab===1?sessions(ticket):audit(ticket);pending.catch(e=>{if(!signal.aborted&&tick===ticket)report(errorText(e))})}
  draw();
}

export const activationOpsStyle=`
.activation-ops .ao-body,.activation-ops .ao-panel,.activation-ops .ao-field{display:grid;min-width:0;gap:9px}
.activation-ops .ao-body{gap:16px}.activation-ops .ao-grid,.activation-ops .ao-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:12px;align-items:start}
.activation-ops .ao-actions,.activation-ops .ao-check,.activation-ops .ao-session{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.activation-ops .ao-check input{width:auto;min-width:0}.activation-ops :is(input:not([type=checkbox]),textarea){width:100%;min-width:0}
.activation-ops .ao-panel :is(button,p,h3,label,small){overflow-wrap:anywhere}.activation-ops .ao-panel :is(h3,p){margin:0}
.activation-ops .ao-row,.activation-ops .ao-session{padding-block:10px;border-bottom:1px solid var(--line)}.activation-ops .ao-session p{width:100%}
.activation-ops .ao-thumb img{max-width:100%;max-height:86px;object-fit:contain}.activation-ops .ao-preview{background:var(--card-sub);border-radius:var(--panel-radius);padding:12px}
.activation-ops .ao-device{display:grid;align-items:center;grid-template-columns:minmax(0,1.7fr) minmax(100px,1fr);gap:12px;padding:14px;border-radius:var(--panel-radius);background:var(--card);max-width:680px;margin:auto}
.activation-ops .ao-preview:not([data-mode="0"]) .ao-device{grid-template-columns:1fr;max-width:320px}
.activation-ops .ao-copy{display:grid;gap:8px;min-width:0}.activation-ops .ao-copy img{max-width:100%;max-height:240px;object-fit:contain}
.activation-ops .ao-qr-preview{padding:15px 8px;border:1px dashed var(--line);border-radius:var(--control-radius);text-align:center}
.activation-ops .ao-price{font-size:1.45em}.activation-ops .ao-cta,.activation-ops [aria-pressed=true]{color:var(--accent);background:var(--sel);border-radius:var(--control-radius);padding:6px 10px}
.activation-ops .ao-contact-assets,.activation-ops .ao-contact-preview{display:grid;gap:9px;min-width:0}
.activation-ops .ao-contact-preview{padding-block:10px;border-top:1px solid var(--line)}
.activation-ops :is(.ao-qr-thumb,.ao-contact-preview) img{width:auto;max-width:100%;height:auto;max-height:176px;object-fit:contain;justify-self:start}
.activation-ops .ao-message[data-error=true],.activation-ops .ao-field-error{color:var(--danger,#b42318)}
.activation-ops [aria-invalid=true]{border-color:var(--danger,#b42318);outline:2px solid var(--danger,#b42318)}
.activation-ops .ao-phase{font-weight:600;margin-top:6px}
.activation-ops .ao-message:empty{display:none}.activation-ops .ao-confirm{max-width:min(440px,92vw)}.activation-ops .ao-confirm :is(p,label){margin-block:14px}
@media(max-width:480px){.activation-ops .ao-row,.activation-ops .ao-grid{grid-template-columns:1fr}.activation-ops .ao-device{gap:7px;padding:8px}.activation-ops .ao-qr-preview{padding:9px 4px}}
`;
