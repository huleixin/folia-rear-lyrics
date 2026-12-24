const fs=require('fs');
const path=require('path');
const {createRequire}=require('module');
const root=path.resolve(__dirname,'..','..');
const localRequire=createRequire(path.join(root,'package.json'));
const {chromium}=localRequire('playwright');
const text=fs.readFileSync(path.join(root,'src/components/visualizer/workshop/secondBatch/Hz52.ts'),'utf8');
// Node 24 strips TS only for this isolated renderer fixture; no music or network input.
const code=require('node:module').stripTypeScriptTypes(text,{mode:'transform'}).replaceAll('export function','function')+';exports.drawHz52=drawHz52;';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:800,height:750},deviceScaleFactor:1});
 await page.setContent('<body style="margin:0;background:transparent"><canvas id="stage"></canvas></body>');
 await page.addScriptTag({content:'var exports={};'+code+';window.hz=exports;'});
 const result=await page.evaluate(()=>{
   const can=document.querySelector('#stage'),ctx=can.getContext('2d');
   const line={text:'微光落在海面',startTime:0,endTime:8,translation:'Light upon the sea',romanization:'wei guang',words:['微','光','落','在','海','面'].map((text,i)=>({text,startTime:i*.6,endTime:(i+1)*.6}))};
   const presets={transparentBackground:false,lyricScale:100,intensity:100,rings:8,accentColor:'#7894AE',reach:1,beatSensitivity:1,sensitivity:1,opacity:.8,fontScale:1};
   const audio=(value)=>({available:true,power:value,bands:{bass:value,lowMid:value*.7,mid:0,vocal:0,treble:0}});
   const none={available:false,power:null,bands:null};
   const context=(target,quality='normal',instance='test')=>({abi:1,target,track:{instance,title:'原创测试曲目',artist:'Synthetic fixture',duration:180,cover:'unavailable'},lyrics:[line],appearance:{fontFamily:'Arial, Microsoft YaHei, sans-serif',fontWeight:650,lyricsScale:1,subtitleScale:1,transparent:false,showText:true,showTranslation:true,subtitleContentMode:'translation',staticMode:false,quality,theme:{background:'#131B27',primary:'#ffffff',accent:'#7894AE'}}});
   const frame=(time,signal=none,discontinuity=false,paused=false)=>({lyricTime:time,paused,discontinuity,lineIndex:0,wordIndex:Math.min(5,Math.floor(time/.6)),wordProgress:(time%.6)/.6,audio:signal});
   const rear={width:765,height:462,safeArea:{left:250,top:78,width:495,height:280},orientation:'landscape'};
   const front={width:412,height:732,safeArea:{left:0,top:0,width:412,height:732},orientation:'portrait'};
   function fit(size){can.width=size.width;can.height=size.height}
   function paint(c,f,s,p=presets,x=ctx){window.hz.drawHz52(x,c,f,s,p,null);}
   function digest(x=ctx){const d=x.getImageData(0,0,x.canvas.width,x.canvas.height).data;let h=2166136261;for(let i=0;i<d.length;i+=1)h=Math.imul(h^d[i],16777619);return h>>>0;}
   function assert(cond,msg){if(!cond)throw Error(msg)}
   fit(rear);const rc=context('rear');paint(rc,frame(1,none,true),rear);
   const noData1=digest();paint(rc,frame(1,none),rear);assert(noData1===digest(),'unavailable stationary non-beat contour changed');
   const noDataFrame=digest();paint(rc,frame(1,audio(.03)),rear);
   paint(rc,frame(1.02,audio(.9)),rear);
   assert(digest()!==noDataFrame,'true bass onset did not affect contour');
   paint(rc,frame(1.5,audio(.5)),rear);
   const atPause=frame(1.5,audio(.5),false,true);paint(rc,atPause,rear);const frozen=digest();paint(rc,atPause,rear);assert(digest()===frozen,'pause repaint not deterministic');
   const data=ctx.getImageData(0,0,rear.width,rear.height).data;
   let whiteInSafe=0,whiteOutside=0,opaqueLeft=0,colorsLeft=new Set();
   for(let y=0;y<rear.height;y++)for(let x=0;x<rear.width;x++){
      const i=(y*rear.width+x)*4;
      const white=data[i]>220&&data[i+1]>220&&data[i+2]>220&&data[i+3]>200;
      if(white){if(x<250||x>=745||y<78||y>=358)whiteOutside++;else whiteInSafe++;}
      if(x<230&&data[i+3]===255){opaqueLeft++;colorsLeft.add((data[i]<<16)|(data[i+1]<<8)|data[i+2]);}
   }
   assert(whiteInSafe>20&&whiteOutside===0,'rear safe glyph clipping failed');
   assert(opaqueLeft===230*rear.height&&colorsLeft.size>=8,'rear left backdrop absent/flat');
   const fresh=document.createElement('canvas');fresh.width=rear.width;fresh.height=rear.height;const fctx=fresh.getContext('2d');
   const changed=context('rear','normal','new-track');
   paint(changed,frame(.2,none,true),rear,presets,ctx);paint(changed,frame(.2,none,true),rear,presets,fctx);
   assert(digest(ctx)===digest(fctx),'track rollover held stale rings');
   paint(changed,frame(1,none,true),rear,{...presets,transparentBackground:true});
   assert(ctx.getImageData(0,0,1,1).data[3]===0,'transparent stage inserted opaque background');
   const trials=[];
   for(const [s,target,quality] of [[front,'front','normal'],[rear,'rear','normal'],[rear,'rear','low']]){
      fit(s);const cc=context(target,quality,target+quality),samples=[];
      for(let n=0;n<120;n++){
       const t=n/30,b=n%12===4?0.9:.08;
       const begin=performance.now();paint(cc,frame(t,audio(b),n===0),s);samples.push(performance.now()-begin);
      }
      samples.sort((a,b)=>a-b);trials.push({target,quality,p50:samples[60],p95:samples[114],max:samples[119]});
   }
   fit(rear);const light={...context('rear','normal','light'),appearance:{...context('rear').appearance,theme:{background:'#F2E8DA',primary:'#222222',accent:'#7894AE'}}};
   for(let n=0;n<74;n++){const t=n/30,b=n%13===4?.86:.04;paint(light,frame(t,audio(b),n===0),rear,presets);}
   return {whiteInSafe,whiteOutside,opaqueLeft,leftColors:colorsLeft.size,trials};
 });
 if(process.argv[2])await page.locator('#stage').screenshot({path:process.argv[2]});
 console.log(JSON.stringify(result));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
