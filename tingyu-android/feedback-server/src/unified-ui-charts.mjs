// Self-contained renderer for Worker-serialized browser functions. Missing samples are
// gaps, not zero; only a server-declared comparable group may produce a summed series.
export function renderUnifiedCharts({root,response,compact=false,product='all',signal}) {
  const doc=root.ownerDocument, ns='http://www.w3.org/2000/svg';
  const el=(p,t,txt,cls)=>{const n=doc.createElement(t);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;p.append(n);return n};
  const svg=(p,t,a={})=>{const n=doc.createElementNS(ns,t);for(const [k,v] of Object.entries(a))n.setAttribute(k,v);p.append(n);return n};
  const names={android:'Android',drive:'Drive',all:'合计'};
  const labels={dau:'每日活跃设备',newDevices:'每日新增设备',listeningSeconds:'每日有效播放时长',validPlays:'每日有效播放次数',dailyDownloads:'每日下载次数',downloads:'每日下载次数'};
  const colors={android:'#477da3',drive:'#24968d',all:'#8875ad'};
  const grid=el(root,'div',null,'unified-chart-grid');
  const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  const allSeries=(Array.isArray(response?.series)?response.series:[]).filter(s=>s&&Array.isArray(s.points)&&(product==='all'||s.product===product)&&(!compact||['dau','newDevices'].includes(s.id)));
  // A product with no records does not consume five empty cards. Keep each
  // missing metric named in a grouped state; comparable partners remain
  // visible as missing series rather than becoming zeros.
  const metricUnit=s=>['dau','newDevices'].includes(s.id)&&['ID','台','count'].includes(s.unit)?'台':s.unit;
  const keyFor=s=>JSON.stringify([s.id,metricUnit(s),s.timezone,labels[s.id]?'':s.product]);
  const raw=allSeries.filter(s=>s.points.some(p=>valid(p?.value))||allSeries.some(v=>v!==s&&keyFor(v)===keyFor(s)&&v.points.some(p=>valid(p?.value))));
  const absent=allSeries.filter(s=>!raw.includes(s));
  const dateOK=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d+'T00:00:00Z'));
  const groups=new Map();
  for(const s of raw){
    if(!['android','drive'].includes(s.product))continue;
    const k=keyFor(s);
    if(!groups.has(k))groups.set(k,[]);groups.get(k).push(s);
  }
  if(!groups.size&&(compact||!absent.length))el(grid,'p','该时间范围暂无可展示趋势。','muted');
  for(const ss of groups.values()){
    const first=ss[0],title=labels[first.id]||(['driveLaunchDailyUtc','driveLaunches'].includes(first.id)?'每日启动观测设备（UTC）':String(first.label||'运营趋势'));
    const box=el(grid,'section',null,'card unified-chart');
    el(box,'h3',title);
    const partialDay=ss.flatMap(s=>s.points).find(p=>p?.todayPartial===true)?.day || '';
    // Calculate the current date in the declared sample timezone, independently of browser timezone.
    let today=partialDay;
    if(!today && !ss.some(s=>s.points.some(p=>p&&typeof p.todayPartial==='boolean')))try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:first.timezone||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const pick=t=>parts.find(p=>p.type===t)?.value;today=[pick('year'),pick('month'),pick('day')].join('-')}catch{}
    const dates=[...new Set(ss.flatMap(s=>s.points.map(p=>p?.day)))].filter(dateOK).sort();
    if(!dates.length){el(box,'p','暂无记录。','muted');continue}
    const dayMs=86400000,start=Date.parse(dates[0]+'T00:00:00Z'),end=Date.parse(dates.at(-1)+'T00:00:00Z');
    let days=dates;
    if(end-start<=90*dayMs)days=Array.from({length:(end-start)/dayMs+1},(_,i)=>new Date(start+i*dayMs).toISOString().slice(0,10));
    const series=ss.map(s=>({product:s.product,values:new Map(s.points.filter(p=>p&&dateOK(p.day)).map(p=>[p.day,valid(p.value)?p.value:null]))}));
    if(product==='all'&&first.comparableGroup&&series.length===2&&new Set(series.map(s=>s.product)).size===2&&ss.every(s=>s.comparableGroup===first.comparableGroup&&s.productAttribution==='product-only'&&['ok','available'].includes(s.status))){
      series.push({product:'all',values:new Map(days.map(d=>[d,series.every(s=>valid(s.values.get(d)))?series.reduce((n,s)=>n+s.values.get(d),0):null]))});
    }
    const seconds=first.unit==='秒'||first.id==='listeningSeconds',scale=seconds?3600:1;
    const unit=seconds?'小时':metricUnit(first)||'';
    const format=v=>valid(v)?(seconds&&v>0&&v/scale<0.01?'＜0.01':(v/scale).toLocaleString('zh-CN',{maximumFractionDigits:seconds?2:0}))+' '+unit:'暂无数据';
    const seriesState=ss.some(s=>s.status==='error')?' · 数据接口异常':ss.some(s=>s.status==='partial')?' · 部分数据':'';
    const meta=el(box,'p',(first.timezone==='Asia/Shanghai'?'北京时间':first.timezone==='UTC'?'世界协调时间（UTC）':'时间口径未声明')+(days.includes(today)?' · 今日截至当前':'')+(series.length===1?' · '+names[first.product]:series.length===2?' · 独立观测，不相加':' · 可比口径合计')+seriesState ,'muted chart-meta');
    const legend=el(box,'div',null,'chart-legend'),hidden=new Set();
    const surface=el(box,'div',null,'chart-surface');
    const info=el(box,'div','选择日期查看具体数值。','chart-tooltip');info.setAttribute('role','status');info.setAttribute('aria-live','polite');
    const bar=['newDevices','downloads','dailyDownloads','driveDownloads','driveVerifiedUpdateEvents'].includes(first.id),area=seconds;
    let selected=Math.max(0,days.length-1),graph,axisLabels,maxY;
    const show=i=>{selected=Math.max(0,Math.min(days.length-1,i));info.replaceChildren();el(info,'strong',days[selected]+(days[selected]===today?'（今日截至当前）':''));
      for(const s of series)if(!hidden.has(s.product)){const v=el(info,'span',names[s.product]+' '+format(s.values.get(days[selected])));v.style.color=colors[s.product]}
    };
    for(const s of series){const b=el(legend,'button',names[s.product],'chart-key');b.type='button';b.setAttribute('aria-pressed','true');b.style.setProperty('--series-color',colors[s.product]);b.onclick=()=>{if(hidden.has(s.product))hidden.delete(s.product);else hidden.add(s.product);b.setAttribute('aria-pressed',String(!hidden.has(s.product)));draw();show(selected)}}
    function draw(){
      surface.replaceChildren();
      const visible=series.filter(s=>!hidden.has(s.product));
      const width=Math.max(240,Math.round(surface.clientWidth||500)),height=compact?196:256,left=56,right=12,top=26,bottom=32,w=width-left-right,h=height-top-bottom;
      const vals=visible.flatMap(s=>[...s.values.values()].filter(valid).map(v=>v/scale));
      if(!vals.length){el(surface,'p',visible.length?'暂无有效采样记录。':'请选择要显示的数据系列。','chart-empty muted');return}
      const topValue=Math.max(...vals),rough=topValue/4||1,power=10**Math.floor(Math.log10(rough));
      const step=Math.max(seconds?0.01:1,[1,2,2.5,5,10].find(n=>n*power>=rough)*power);
      maxY=Math.max(step*4,Math.ceil(topValue/step)*step);
      graph=svg(surface,'svg',{viewBox:'0 0 '+width+' '+height,width:'100%',height,role:'img','aria-label':title+' ('+unit+')',tabindex:'0'});
      const x=i=>left+w*(i+.5)/days.length,y=v=>top+h*(1-v/scale/maxY);
      const tx=(x,y,str,a={})=>{const n=svg(graph,'text',{x,y,fill:'var(--muted)',...a});n.textContent=str;return n};
      tx(left-7,12,unit,{'text-anchor':'end','data-axis-unit':'true'});
      for(let t=0;t<=4;t++){let v=maxY*t/4,yy=top+h*(1-t/4);svg(graph,'line',{x1:left,x2:width-right,y1:yy,y2:yy,stroke:'var(--line)','stroke-dasharray':t===0?'none':'3 3'});tx(left-7,yy+4,v.toLocaleString('zh-CN',{maximumFractionDigits:seconds?2:0,notation:v>=100000?'compact':'standard'}),{'text-anchor':'end','data-axis-tick':'true'})}
      // Keep the full date at both ends. Reserve their measured text bounds
      // before admitting intermediate labels, independent of chart width/font.
      const labelsN=Math.max(2,Math.floor(w/60)),interval=Math.max(1,Math.ceil((days.length-1)/(labelsN-1)));
      const axisLabel=(i,label,anchor,px=x(i))=>tx(px,height-9,label,{'text-anchor':anchor,'data-axis-date':days[i]});
      if(days.length===1)axisLabel(0,days[0],'middle');
      else {
        const firstTick=axisLabel(0,days[0],'start',left),lastTick=axisLabel(days.length-1,days.at(-1),'end',width-right);
        const bounds=n=>{try{const b=n.getBBox();if(b.width>0)return {left:b.x,right:b.x+b.width}}catch{}const px=Number(n.getAttribute('x')),tw=n.textContent.length*7,anchor=n.getAttribute('text-anchor');return {left:px-(anchor==='end'?tw:anchor==='middle'?tw/2:0),right:px+(anchor==='start'?tw:anchor==='middle'?tw/2:0)}};
        const lastLeft=bounds(lastTick).left;let previousRight=bounds(firstTick).right;
        for(let i=interval;i<days.length-1;i+=interval){
          const tick=axisLabel(i,days[i].slice(5),'middle'),b=bounds(tick);
          if(b.left<previousRight+8||b.right>lastLeft-8)tick.remove();else previousRight=b.right;
        }
      }
      const todayIndex=days.indexOf(today);if(todayIndex>=0)svg(graph,'rect',{x:x(todayIndex)-w/days.length/2,y:top,width:w/days.length,height:h,fill:'var(--accent)',opacity:'.07'});
      visible.forEach((s,j)=>{
        const color=colors[s.product],slot=w/days.length;
        let segment=[];
        function flush(){if(!segment.length)return;const path=segment.map(([px,py],i)=>(i?'L':'M')+px+' '+py).join(' ');
          if(area&&segment.length>1)svg(graph,'path',{d:path+' L'+segment.at(-1)[0]+' '+(top+h)+' L'+segment[0][0]+' '+(top+h)+' Z',fill:color,opacity:'.12'});
          if(segment.length>1)svg(graph,'path',{d:path,fill:'none',stroke:color,'stroke-width':2,'stroke-linejoin':'round'});
          if(days.length<=30||segment.length===1)segment.forEach(([cx,cy])=>svg(graph,'circle',{cx,cy,r:2.6,fill:color}));segment=[];}
        days.forEach((d,i)=>{const v=s.values.get(d);if(!valid(v)){flush();return}
          if(bar){const span=Math.min(26,slot*.68)/visible.length;svg(graph,'rect',{x:x(i)-span*visible.length/2+j*span,y:y(v),width:Math.max(.8,span-1),height:Math.max(v===0?0:.7,top+h-y(v)),fill:color,rx:1.5})}
          else segment.push([x(i),y(v)]);});flush();
      });
      const cursor=svg(graph,'line',{x1:x(selected),x2:x(selected),y1:top,y2:top+h,stroke:'var(--muted)','stroke-dasharray':'4 3',opacity:'.7'});
      function choose(e){const r=graph.getBoundingClientRect(),px=(e.clientX-r.left)*width/r.width;const i=Math.round((px-left)*days.length/w-.5);show(i);cursor.setAttribute('x1',x(selected));cursor.setAttribute('x2',x(selected))}
      graph.addEventListener('pointermove',choose);graph.addEventListener('click',choose);
      graph.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(selected+(e.key==='ArrowLeft'?-1:1));cursor.setAttribute('x1',x(selected));cursor.setAttribute('x2',x(selected))}});
    }
    let lastWidth=surface.clientWidth;const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(!surface.isConnected){observer.disconnect();return}if(surface.clientWidth!==lastWidth){lastWidth=surface.clientWidth;draw()}}):null;
    draw();if(observer){observer.observe(surface);if(signal)signal.addEventListener('abort',()=>observer.disconnect(),{once:true});}show(selected);
    if(!compact){const notes=el(box,'details',null,'chart-detail');el(notes,'summary','统计口径');for(const s of ss)el(notes,'p',typeof s.note==='string'&&/[㐀-鿿]/.test(s.note)?s.note:'按已观测匿名设备独立统计，缺失记录保留空值。','muted');const details=el(box,'details',null,'chart-detail');el(details,'summary','每日数值');const wrap=el(details,'div',null,'table-scroll'),table=el(wrap,'table',null,'data-table'),tr=el(el(table,'thead'),'tr');
      el(tr,'th','日期');series.forEach(s=>el(tr,'th',names[s.product]));const body=el(table,'tbody');for(const d of days){const row=el(body,'tr');el(row,'td',d+(d===today?'（今日）':''));for(const s of series)el(row,'td',format(s.values.get(d)))}
    }
  }
  if(!compact){
    if(absent.length){
      const box=el(grid,'section',null,'card unified-chart chart-missing-summary');
      el(box,'h3','暂无有效趋势记录的指标');
      for(const p of ['android','drive']){
        const list=absent.filter(s=>s.product===p);
        if(list.length)el(box,'p',names[p]+'：'+list.map(s=>labels[s.id]||s.label||'运营指标').join('、'),'muted');
      }
      el(box,'p','尚未接入、未观测或读取异常的指标均未绘为零；可查看数据接入情况。','muted');
    }
  }
  if(!compact&&(product==='all'||product==='android')&&response?.products?.android?.monthly?.length){
    const box=el(grid,'section',null,'card unified-chart');el(box,'h3','Android 月度观测');el(box,'p','按月独立观测安装设备，不能将每日活跃设备相加。','muted');
    const table=el(el(box,'div',null,'table-scroll'),'table',null,'data-table'),tr=el(el(table,'thead'),'tr');
    ['月份','月活跃设备','新增设备'].forEach(t=>el(tr,'th',t));for(const m of response.products.android.monthly){const row=el(table,'tr');[m.month,m.mau,m.newDevices].forEach(v=>el(row,'td',v==null?'暂无数据':String(v)))}
  }
  return grid;
}

export const unifiedChartStyle = `
.unified-chart-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;min-width:0}
.unified-chart{min-width:0;overflow-wrap:anywhere;padding:18px;align-content:start}
.chart-missing-summary{grid-column:1/-1}
.unified-chart h3{margin:0 0 4px;font-size:16px}
.chart-meta{margin:0 0 10px;font-size:12px}
.chart-legend,.chart-tooltip{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
.chart-key{display:inline-flex;align-items:center;gap:6px;border:0;background:none;color:var(--fg);padding:6px 8px;min-height:32px;font-size:13px}
.chart-key:before{content:'';width:10px;height:10px;border-radius:50%;background:var(--series-color)}
.chart-key[aria-pressed=false]{opacity:.55;text-decoration:line-through}
.chart-surface{min-width:0;min-height:160px;overflow:hidden}
.chart-surface svg{display:block;touch-action:pan-y;font-size:11px}
.chart-tooltip{font-size:12px;min-height:34px;padding:6px 10px;background:var(--card-sub);border-radius:8px;font-variant-numeric:tabular-nums}
.chart-tooltip strong{font-size:12px}
.version-bar-row{margin:14px 0}.version-bar-heading{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 10px;font-size:13px;align-items:center}.version-bar-heading strong{white-space:nowrap;font-variant-numeric:tabular-nums}.version-bar-track{height:8px;border-radius:4px;background:var(--card-sub);margin-top:5px;overflow:hidden}.version-bar-track>div{height:100%;border-radius:4px}
.chart-detail{margin-top:10px}
.chart-detail summary{cursor:pointer;color:var(--accent)}
.chart-empty{min-height:150px;display:grid;place-items:center}
@media(max-width:900px){.unified-chart-grid{grid-template-columns:minmax(0,1fr)}}
@media(max-width:480px){.unified-chart{padding:12px}.chart-legend,.chart-tooltip{gap:6px 10px}}
`;

export function renderUnifiedVersionBars({root,rows,product='all'}){
  const doc=root.ownerDocument,make=(p,t,text,cls)=>{const n=doc.createElement(t);if(cls)n.className=cls;if(text!=null)n.textContent=text;p.append(n);return n};
  const grid=make(root,'div',null,'unified-chart-grid');
  for(const source of (product==='all'?['android','drive']:[product])){
    const items=(rows||[]).filter(r=>r.product===source&&typeof r.devices==='number'&&Number.isFinite(r.devices)&&r.devices>=0).sort((a,b)=>b.devices-a.devices);
    const box=make(grid,'section',null,'card unified-chart');make(box,'h3',(source==='android'?'Android':'Drive')+' · 版本分布');
    if(!items.length){make(box,'p','暂无版本观测记录。','muted');continue}
    const maximum=Math.max(1,...items.map(x=>x.devices));
    for(const r of items.slice(0,10)){
      const row=make(box,'div',null,'version-bar-row');const heading=make(row,'div',null,'version-bar-heading');
      make(heading,'span',String(r.versionName??'未记录版本')+(r.versionCode!=null?' ('+r.versionCode+')':'')+' · '+(({stable:'正式版',private_beta:'内测',testing:'旧测试',archive:'历史归档'}[r.channel]||'其他渠道')));
      make(heading,'strong',r.devices.toLocaleString('zh-CN')+' 台'+(typeof r.sharePercent==='number'&&Number.isFinite(r.sharePercent)?' · '+r.sharePercent.toFixed(1)+'%':''));
      const track=make(row,'div',null,'version-bar-track');track.setAttribute('aria-hidden','true');const fill=make(track,'div');fill.style.width=100*r.devices/maximum+'%';fill.style.background=source==='android'?'#477da3':'#24968d';
    }
    if(items.length>10)make(box,'p','显示观测设备最多的 10 个版本，完整记录见明细。','muted');
  }
  return grid;
}
