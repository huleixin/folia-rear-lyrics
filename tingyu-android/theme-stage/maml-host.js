// MAML uses initialScale=100 without native hosts' wide-viewport setup. Native rear hosts use
// Android's density-aware default. Normalize the entire browsing context, so
// rem/vw/media queries, DOM measurements and Canvas share native CSS coordinates.
(()=>{
 const frame=document.getElementById('renderer'),queue=[];
 const size=()=>{
  const dpr=Number.isFinite(devicePixelRatio)&&devicePixelRatio>0?devicePixelRatio:1;
  const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight;
  const pageScale=window.visualViewport?.scale||1;
  const logicalWidth=Math.max(1,Math.round(width*pageScale)),logicalHeight=Math.max(1,Math.round(height*pageScale));
  frame.style.width=logicalWidth+'px';frame.style.height=logicalHeight+'px';frame.style.transform='scale('+(width/logicalWidth)+','+(height/logicalHeight)+')';
  window.TINGYU_HOST_GEOMETRY={kind:'MAML-page-scale-to-native-css',hostViewport:[width,height],dpr,pageScale,cssViewport:[logicalWidth,logicalHeight],cssToHost:[width/logicalWidth,height/logicalHeight],resourceBuildId:window.TINGYU_THEME_BUILD.resourceBuildId};
 };
 const call=(name,args)=>{const fn=frame.contentWindow?.[name];if(typeof fn==='function')return fn(...args);if(queue.length>=32)queue.shift();queue.push([name,args]);};
 for(const name of ['themeAccept','themeRefresh','themeLifecycle','themeAodState','themeSuspendForFallback'])window[name]=(...args)=>call(name,args);
 // Obsolete animation ticks must never be replayed after a renderer reload.
 window.themeAodFrame=(...args)=>frame.contentWindow?.themeAodFrame?.(...args);
 window.themeDiagnostics=()=>({...frame.contentWindow?.themeDiagnostics?.(),hostGeometry:window.TINGYU_HOST_GEOMETRY});
 frame.addEventListener('load',()=>{for(const [name,args]of queue.splice(0))call(name,args);});
 window.addEventListener('resize',size);window.visualViewport?.addEventListener('resize',size);size();frame.src='renderer.html';
})();
