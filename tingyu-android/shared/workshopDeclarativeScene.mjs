// workshopDeclarativeScene.mjs - shared Worker/Web finite scene data contract.
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>record(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const hex=v=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v);
const between=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const one=(v,choices)=>choices.includes(v);
export function parseDeclarativeScene(v){
 if(!exact(v,['renderer','color','accentColor','backgroundColor','shape','gradient','layers'])||v.renderer!=='lyrics-scene-v1'||![v.color,v.accentColor,v.backgroundColor].every(hex)||!one(v.shape,['circle','square','diamond']))return null;
 const g=v.gradient;
 if(!exact(g,['color','direction'])||!hex(g.color)||!one(g.direction,['vertical','horizontal','diagonal','radial']))return null;
 if(!Array.isArray(v.layers)||v.layers.length<1||v.layers.length>6)return null;
 let total=0;
 const layers=[];
 for(const l of v.layers){
  if(!exact(l,['kind','color','opacity','count','x','y','size','spread','motion','speed','reactivity'])||!one(l.kind,['rings','bars','particles','marks'])||!hex(l.color)||!Number.isInteger(l.count)||!between(l.count,1,60)||!between(l.opacity,0,1)||!between(l.x,0,1)||!between(l.y,0,1)||!between(l.size,.01,1)||!between(l.spread,0,1)||!one(l.motion,['still','orbit','wave','rise','pulse'])||!between(l.speed,0,2)||!between(l.reactivity,0,1))return null;
  total+=l.count;if(total>120)return null;layers.push(Object.freeze({...l}));
 }
 return Object.freeze({renderer:v.renderer,color:v.color,accentColor:v.accentColor,backgroundColor:v.backgroundColor,shape:v.shape,gradient:Object.freeze({...g}),layers:Object.freeze(layers)});
}
