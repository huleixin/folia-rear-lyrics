// MAML uses initialScale=100 without native hosts' wide-viewport setup. Native rear hosts use
// Android's density-aware default. Normalize the entire browsing context, so
// rem/vw/media queries, DOM measurements and Canvas share native CSS coordinates.
(()=>{
 const frame=document.getElementById('renderer'),queue=[];
 const size=()=>{
  const dpr=Number.isFinite(devicePixelRatio)&&devicePixelRatio>0?devicePixelRatio:1;
  const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight;
  const pageScale=window.visualViewport?.scale??1;
  // A sleeping MAML WebView can briefly have no layout. Do not resize
  // canvases, WebGL surfaces and the image viewport down to a single pixel.
  if(document.hidden || width<=0 || height<=0 || !Number.isFinite(pageScale) || pageScale<=0)return;
  const logicalWidth=Math.max(1,Math.round(width*pageScale)),logicalHeight=Math.max(1,Math.round(height*pageScale));
  const last=window.TINGYU_HOST_GEOMETRY;
  if(last && last.hostViewport[0]===width && last.hostViewport[1]===height && last.dpr===dpr && last.pageScale===pageScale)return;
  frame.style.width=logicalWidth+'px';frame.style.height=logicalHeight+'px';frame.style.transform='scale('+(width/logicalWidth)+','+(height/logicalHeight)+')';
  window.TINGYU_HOST_GEOMETRY={kind:'MAML-page-scale-to-native-css',hostViewport:[width,height],dpr,pageScale,cssViewport:[logicalWidth,logicalHeight],cssToHost:[width/logicalWidth,height/logicalHeight],resourceBuildId:window.TINGYU_THEME_BUILD.resourceBuildId};
 };
 const call=(name,args)=>{const fn=frame.contentWindow?.[name];if(typeof fn==='function')return fn(...args);if(queue.length>=32)queue.shift();queue.push([name,args]);};
 for(const name of ['themeAccept','themeRefresh','themeLifecycle','themeAodState','themeSuspendForFallback'])window[name]=(...args)=>{
  if(name==='themeLifecycle' && ['init','resume','exitAod','resume-gap'].includes(args[0]))size();
  return call(name,args);
 };
 // Obsolete animation ticks must never be replayed after a renderer reload.
 window.themeAodFrame=(...args)=>frame.contentWindow?.themeAodFrame?.(...args);
 window.themeDiagnostics=()=>({...frame.contentWindow?.themeDiagnostics?.(),hostGeometry:window.TINGYU_HOST_GEOMETRY});
 frame.addEventListener('load',()=>{for(const [name,args]of queue.splice(0))call(name,args);});
 document.addEventListener('visibilitychange',size);window.addEventListener('pageshow',size);
 window.addEventListener('resize',size);window.visualViewport?.addEventListener('resize',size);size();frame.src='renderer.html';
})();
