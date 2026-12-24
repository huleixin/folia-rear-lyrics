/** Real headless Chromium Canvas2D probe. Uses synthetic text and no music/network. */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { rolldown } from 'rolldown';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out=path.resolve(process.argv[2] || path.join(os.tmpdir(),'tingyu-word-tide-probe'));
await mkdir(out,{recursive:true});
const bundle=await rolldown({input:path.join(root,'src/components/visualizer/workshop/secondBatch/WordTide.ts')});
const {output}=await bundle.generate({format:'iife',name:'WordTideProbe'}); const transpiled=output[0].code; await bundle.close();
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:765,height:462},deviceScaleFactor:1});
 await page.setContent('<html><body style="margin:0;background:#080810"><canvas id="stage"></canvas></body></html>');
 await page.addScriptTag({content:transpiled+';window.drawWordTide=WordTideProbe.drawWordTide;'});
 const logs=await page.evaluate(async()=>{
  const c=document.getElementById('stage'),ctx=c.getContext('2d',{willReadFrequently:true});
  const draw=window.drawWordTide;
  const words=['风从','海面','吹过','静静','入梦'];
  const line={text:words.join(''),startTime:1,endTime:6,words:words.map((text,i)=>({text,startTime:i+1,endTime:i+2})),translation:'Synthetic visual timing fixture',romanization:''};
  const base={abi:1,target:'rear',track:{instance:'test-fixture-discrete',title:'Synthetic Test',artist:'Test artist',duration:20,cover:'unavailable'},lyrics:Array.from({length:16},(_,i)=>({...line,text:i%3===1?'A Quiet tide moves across the night':line.text})),
     appearance:{fontFamily:'sans-serif',fontWeight:650,lyricsScale:1,subtitleScale:1,transparent:false,showText:true,showTranslation:true,subtitleContentMode:'translation',staticMode:false,quality:'normal',theme:{primary:'#F2EDF8',accent:'#B7A3E9',background:'#161421'}}};
  const frame={lyricTime:3.3,paused:false,discontinuity:false,lineIndex:0,wordIndex:2,wordProgress:.3,audio:{available:false,power:null,bands:null}};
  const sizes=[
    {label:'rear',width:765,height:462,safeArea:{left:239,top:88,width:500,height:275}},
    {label:'front',width:412,height:732,safeArea:{left:0,top:0,width:412,height:732}},
    {label:'narrow',width:230,height:200,safeArea:{left:70,top:35,width:152,height:127}},
  ];
  const stats=[];
  const hash=(d)=>{let n=2166136261;for(const b of d){n=Math.imul(n^b,16777619)}return n>>>0};
  for(const s of sizes){
   c.width=s.width;c.height=s.height;
   const size={width:s.width,height:s.height,safeArea:s.safeArea,orientation:s.width>s.height?'landscape':'portrait'};
   const context={...base,target:s.label==='front'?'front':'rear'};
   draw(ctx,context,frame,size,{},null);
   const all=ctx.getImageData(0,0,s.width,s.height).data;
   const leftW=Math.max(1,s.safeArea.left);
   const leftHash=hash(ctx.getImageData(0,0,leftW,s.height).data);
   const rightHash=hash(ctx.getImageData(s.safeArea.left,0,s.width-s.safeArea.left,s.height).data);
   let opaque=0;const colors=new Set();
   for(let i=0;i<all.length;i+=4){if(all[i+3]===255)opaque++;colors.add((all[i]<<16)|(all[i+1]<<8)|all[i+2]);}
   draw(ctx,{...context,appearance:{...context.appearance,showText:false}},frame,size,{},null);
   const hiddenLeft=hash(ctx.getImageData(0,0,leftW,s.height).data);
   const hiddenRight=hash(ctx.getImageData(s.safeArea.left,0,s.width-s.safeArea.left,s.height).data);
   if(s.safeArea.left && leftHash!==hiddenLeft)throw Error('lyrics impacted camera area');
   if(rightHash===hiddenRight) throw Error('lyrics missing from visible area');
   if(opaque!==s.width*s.height) throw Error('backdrop not opaque');
   draw(ctx,context,frame,size,{},null);
   stats.push({label:s.label,opaque,colors:colors.size,leftHash,hiddenLeft,rightHash,hiddenRight,
      image:c.toDataURL('image/png').split(',')[1]});
  }
  const size={width:765,height:462,safeArea:sizes[0].safeArea,orientation:'landscape'};
  c.width=size.width;c.height=size.height;
  const times=[];
  const layoutHashes=new Set();
  for(let n=0;n<240;n++){
   const f={...frame,lyricTime:1+n%60/15,lineIndex:Math.floor(n/15)%16,wordIndex:Math.floor(n%60/15),wordProgress:n%15/15};
   const before=performance.now();draw(ctx,base,f,size,{},null);times.push(performance.now()-before);
   if(n%15===0)layoutHashes.add(hash(ctx.getImageData(0,0,size.width,size.height).data));
  }
  times.sort((a,b)=>a-b);
  return {stats,frameSubmit:{p50:times[120],p95:times[228],max:times[239],note:'desktop CPU Canvas submit only, not Android GPU presented frame time'},distinctLayouts:layoutHashes.size};
 });
 for(const s of logs.stats){await writeFile(path.join(out,s.label+'.png'),Buffer.from(s.image,'base64'));delete s.image;}
 await writeFile(path.join(out,'report.json'),JSON.stringify(logs,null,2));
 console.log(JSON.stringify(logs,null,2));
 console.log('Artifacts: '+out);
}finally{await browser.close();}
