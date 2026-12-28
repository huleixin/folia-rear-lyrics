// SPDX-License-Identifier: AGPL-3.0-or-later
import {clamp,ink,hash,rgbMix} from '../lizi-663-spring-verse/runtime.mjs';
// Only sample the host's already-selected album image. No external databases or third-party media.
// All colors/edges/densities are genuinely calculated; a failed source never produces a fabricated album scan.
export function analyzePixels(bytes,size){
  if(!bytes||bytes.length!==size*size*4)return null;
  const luminance=new Float32Array(size*size),edges=new Float32Array(size*size);
  let hue=[0,0,0],total=0,valid=0;
  for(let i=0;i<size*size;i++){
    const r=bytes[i*4],g=bytes[i*4+1],b=bytes[i*4+2],a=bytes[i*4+3]/255;
    luminance[i]=(r*.2126+g*.7152+b*.0722)/255*a;
    if(a>.25){valid++;const weight=a*(.25+.75*((Math.max(r,g,b)-Math.min(r,g,b))/255));hue[0]+=r*weight;hue[1]+=g*weight;hue[2]+=b*weight;total+=weight;}
  }
  if(valid<size*size*.08||!total)return null;
  for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
    const i=y*size+x,dx=luminance[i+1]-luminance[i-1],dy=luminance[i+size]-luminance[i-size];
    edges[i]=clamp(Math.hypot(dx,dy)*2.3);
  }
  return {size,luminance,edges,color:hue.map(v=>v/total)};
}
function imagePixels(image,doc){
  const side=52,c=doc.createElement('canvas');c.width=c.height=side;
  const g=c.getContext('2d',{willReadFrequently:true});if(!g)return null;
  try{g.drawImage(image,0,0,side,side);return analyzePixels(g.getImageData(0,0,side,side).data,side);}catch{return null;}
}
export function archiveSource(doc,onChange){
  let image=null,url='',state='no-source',data=null,revision=0,dead=false;
  function cancel(){
    if(image){image.onload=image.onerror=null;image=null;}
  }
  function update(next){
    next=typeof next==='string'?next:'';
    if(dead||next===url)return false;
    url=next;cancel();data=null;revision++;
    if(!next){state='no-source';return true;}
    if(!/^(?:https?:\/\/|blob:|data:image\/)/i.test(next)){state='unavailable';return true;}
    state='sampling';const token=revision,im=new Image();image=im;
    if(/^https?:/i.test(next))im.crossOrigin='anonymous';
    im.decoding='async';
    const finish=ok=>{
      if(dead||token!==revision||image!==im)return;
      data=ok?imagePixels(im,doc):null;state=data?'ready':'unavailable';revision++;cancel();onChange?.();
    };
    im.onload=()=>finish(true);im.onerror=()=>finish(false);im.src=next;
    return true;
  }
  return {update,snapshot:()=>({state,data,revision}),dispose(){dead=true;revision++;cancel();data=null;}};
}
// The alternative 'program specimen' option is explicitly a synthetic field, never described as an album.
export function proceduralSample(seed){
  const size=52,luminance=new Float32Array(size*size),edges=new Float32Array(size*size),phase=(hash(seed)%997)/997*Math.PI*2;
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const a=(x-size/2)/size,b=(y-size/2)/size,angle=Math.atan2(b,a),r=Math.hypot(a,b);
    const shells=.5+.5*Math.cos(41*r+3*Math.sin(4*angle+phase)+1.6*Math.sin(a*18-b*7));
    const grain=Math.exp(-Math.pow(r*2.6,4)),v=clamp(shells*grain);
    const at=(y*size+x)*4;data[at]=v*255;data[at+1]=v*243;data[at+2]=v*218;data[at+3]=255;
  }
  return analyzePixels(data,size)??{size,luminance,edges,color:[179,140,108]};
}
// Render the real image analysis onto a tiny cached microscope panel, not an enormous fake specimen.
export function makeAnalysisRaster(doc,sample,mode,slices,accent){
  if(!sample)return null;
  const c=doc.createElement('canvas');c.width=c.height=104;const g=c.getContext('2d');if(!g)return null;
  const n=sample.size,pix=c.width/n,steps=Math.round(clamp(slices,3,7));
  const active=rgbMix([244,237,225],accent,.28),light=rgbMix([207,196,179],accent,.32);
  if(mode==='halftone'){
    const stride=3;
    for(let y=2;y<n;y+=stride)for(let x=2;x<n;x+=stride){
      const i=y*n+x,v=sample.luminance[i],quant=Math.round(v*steps)/steps,r=(.20+Math.pow(v,.75)*1.08)*pix;
      g.fillStyle=ink(light,.14+quant*.72);g.beginPath();g.arc((x+.5)*pix,(y+.5)*pix,r,0,Math.PI*2);g.fill();
    }
    return c;
  }
  const d=g.createImageData(c.width,c.height);
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
    const i=Math.min(n-1,Math.floor(y/pix))*n+Math.min(n-1,Math.floor(x/pix)),value=sample.luminance[i],edge=sample.edges[i];
    const v=Math.round(value*steps)/steps;
    const strength=mode==='edge'?Math.pow(edge,.75):mode==='negative'?Math.pow(1-v,1.25)*.58+edge*.33:v*.44+edge*.72;
    const a=clamp(strength)*.83,offset=(y*c.width+x)*4;
    d.data[offset]=active[0];d.data[offset+1]=active[1];d.data[offset+2]=active[2];d.data[offset+3]=a*255;
  }
  g.putImageData(d,0,0);return c;
}
