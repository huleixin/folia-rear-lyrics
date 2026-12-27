// Resolve the host surface once per paint; no readback, sampling loop or second renderer.
const color = (value) => {
  const text=String(value??'').trim(),hex=/^#([\da-f]{3}|[\da-f]{6})(?:[\da-f]{2})?$/i.exec(text);
  if(hex){const h=hex[1].length===3?[...hex[1]].map(x=>x+x).join(''):hex[1];return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255);}
  const rgb=/^rgba?\(([^)]+)\)$/i.exec(text);
  if(!rgb)return null;
  const channels=rgb[1].trim().split(/[,\s/]+/).slice(0,3).map(v=>parseFloat(v)/(v.endsWith('%')?100:255));
  return channels.length===3&&channels.every(Number.isFinite)?channels.map(v=>Math.max(0,Math.min(1,v))):null;
};
const luminance=(rgb)=>rgb.reduce((sum,v,i)=>sum+(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)*[.2126,.7152,.0722][i],0);
export function hostSurfaceInk(theme={},surface={}){
  const background=color(surface.backdropColor??theme.backgroundColor)??[.04,.03,.08],bg=luminance(background);
  const light=bg>.18,preferred=color(theme.primaryColor),ink=preferred&&(Math.max(bg,luminance(preferred))+.05)/(Math.min(bg,luminance(preferred))+.05)>=4.5?preferred:light?[.14,.11,.19]:[.96,.95,.98];
  return {light,ink};
}
