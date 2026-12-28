/* Original Tingyu neutral, non-game scenery. Generic score-driven effects inspired by
   stellar-stub's permitted program logic. No external assets or game-specific artwork. */
import {clamp} from '../timeline.mjs';
import {disk,finish,halo,layer,polygon} from './panorama.mjs';
const TAU=Math.PI*2;
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const rand=i=>((Math.imul(i+31,1664525)+1013904223)>>>0)/4294967296;
export function frostAt(rows,frame,time){
 const previous=rows[frame.count-1];if(!previous||(!frame.current&&!frame.next))return 0;
 const gap=Math.max(0,(frame.current?.start??time)-previous.end);
 const thaw=frame.current?smooth(frame.elapsed/Math.max(.05,Math.min(.85,frame.current.end-frame.current.start))):0;
 return smooth(gap/1.35)*(1-thaw);
}
export function paintFrost(p,s,frost,day){
 p.save();p.strokeStyle=day?'#7eabbc':'#bfeaff';p.globalAlpha=.55*frost;p.lineWidth=Math.max(.65,s.scale*.8);
 for(const x of [s.width*.07,s.width*.93])for(let i=0;i<9;i++){
   const y=s.height*(.1+i*.1),side=x<s.width/2?1:-1, len=Math.min(s.width,s.height)*(.04+rand(i)*.05)*frost;
   p.beginPath();p.moveTo(x,y);p.lineTo(x+side*len,y+len*.5);
   for(let j=1;j<=3;j++){const u=j/4,px=x+side*len*u,py=y+len*.5*u;p.moveTo(px,py);p.lineTo(px+side*len*.15,py-len*.15);p.moveTo(px,py);p.lineTo(px,py+len*.18);}p.stroke();
 }p.restore();
}
function snowBank(ctx,y,shade){
 ctx.fillStyle=shade;ctx.beginPath();ctx.moveTo(0,300);ctx.lineTo(0,y);
 for(let i=0;i<=8;i++){const x=i*100;ctx.quadraticCurveTo(x+30,y-13*Math.sin(i*1.7),x+100,y+10*Math.cos(i*2));}ctx.lineTo(800,300);ctx.fill();
}
export function snowStation(day){
 const city=layer(),lights=layer();const moon=day?'#fff8df':'#d2efff';
 halo(city,150,82,110,day?'#91c2d9':'#7aafd799');disk(city,150,82,32,moon);
 // A softly rounded modern observatory station, with low snow dunes and long windows.
 for(let i=0;i<5;i++){const x=i*190-80, y=170+Math.sin(i*1.8)*21;polygon(city,day?'#8fb2c2':'#314e67',x,y+30,x+80,y-39,x+160,y+30,x+160,220,x,220);}
 snowBank(city,208,day?'#d1e5e9':'#496b82');snowBank(city,239,day?'#eff7f3':'#7595a9');
 city.save();city.translate(405,150);city.fillStyle=day?'#597d8d':'#203d53';city.fillRect(-138,0,276,71);
 city.beginPath();city.ellipse(0,0,139,53,0,Math.PI,TAU);city.fill();
 city.strokeStyle=moon;city.lineWidth=4;city.beginPath();city.ellipse(0,0,133,47,0,Math.PI,TAU);city.stroke();
 city.fillStyle=day?'#638996':'#142c41';city.fillRect(-149,67,298,11);
 for(let i=0;i<11;i++){const x=-116+i*23;city.fillRect(x,20,16,30);lights.fillStyle='#ffce91';lights.fillRect(405+x+3,173,10,24);}
 city.restore();lights.globalAlpha=.45;halo(lights,405,187,85,'#ffb277');
 return {city:finish(city),lights:finish(lights)};
}
export function cloudHarbor(day){
 const city=layer(),lights=layer();const mist=day?'#c1ede9':'#65aeb3';
 for(let i=0;i<12;i++){const x=rand(i*19)*780,y=64+rand(i*31+2)*181;halo(city,x,y,38+rand(i*9+5)*44,day?'#8ad6da77':'#3d9cbd55');}
 for(let j=0;j<3;j++){
  const x=174+j*230,y=120+j%2*43;city.strokeStyle=day?'#3d9b9b':'#75cfcd';city.lineWidth=2;
  city.beginPath();city.ellipse(x,y,65,21,-.12,0,TAU);city.stroke();
  polygon(city,day?'#a2cece':'#2b6575',x-85,y+22,x+85,y+12,x+48,y+47,x-40,y+50);
  city.fillStyle=day?'#609799':'#1b485e';city.fillRect(x-8,y-64,17,85);
  city.strokeStyle=mist;city.beginPath();city.ellipse(x,y-55,22,8,-.12,0,TAU);city.stroke();
  halo(lights,x,y-55,38,'#b0fff1aa');disk(lights,x,y-55,5,'#c5fff8');
  for(let i=0;i<4;i++){lights.fillStyle='#c4f4e6';lights.fillRect(x-47+i*28,y+21,13,2);}
 }
 city.globalAlpha=.6;city.fillStyle=mist;city.fillRect(0,235,800,10);
 return {city:finish(city),lights:finish(lights)};
}
export function clockCity(day){
 const city=layer(),lights=layer();const copper=day?'#976b4b':'#eabf84';
 halo(city,580,100,150,day?'#efc98d':'#bd714c');
 city.strokeStyle=copper;city.lineWidth=1.6;
 for(let k=0;k<3;k++){city.beginPath();city.arc(580,100,40+k*14,0,TAU);city.stroke();}
 city.save();city.translate(580,100);
 for(let i=0;i<24;i++){city.fillStyle=copper;city.fillRect(-.8,-67,1.6,i%2?4:8);city.rotate(TAU/24);}city.restore();
 for(let j=0;j<16;j++){
   const x=j*52,y=145+rand(j*51)*69,w=24+rand(j*13)*19;city.fillStyle=day?'#b38168':'#47344c';city.fillRect(x,y,w,300-y);
   city.fillStyle=day?'#9d6d50':'#523e59';city.fillRect(x+5,y-12,w-10,12);
   for(let s=0;s<6;s++){lights.fillStyle=s%3?'#efba88':'#b2e8e1';lights.fillRect(x+5+(s%3)*8,y+7+Math.floor(s/3)*11,4,5);}
 }
 lights.globalAlpha=.4;halo(lights,580,100,95,'#ffc88d');city.strokeStyle=copper;city.lineWidth=3;city.beginPath();city.moveTo(580,100);city.lineTo(554,72);city.moveTo(580,100);city.lineTo(615,111);city.stroke();
 return {city:finish(city),lights:finish(lights)};
}
