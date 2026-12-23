/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */
import {optionsOf} from './MoonfallSettings.mjs';
import {keywordColorRanges} from './MoonfallWordcolors.mjs';
export {coverColorsOfPixels} from './MoonfallPalette.mjs';
export const moonfallOptions = settings => optionsOf(settings);
const limitText=(x,max=512)=>typeof x==='string'?x.slice(0,max):'';
const safeColor=x=>typeof x==='string'&&x.length<=64&&!/[;{}]|url\(|var\(/i.test(x)&&CSS.supports('color',x);
export function projectMoonfallLines(lines,colors){
 const wordColors=Array.isArray(colors)?colors.slice(0,128).filter(v=>v&&typeof v.word==='string'&&v.word.length<=128&&safeColor(v.color)).map(v=>({word:v.word,color:v.color})):[];
 return lines.map(line=>{
  let pendingSpace=false;const words=[];
  for(const word of line.words||[]){
   const raw=limitText(word.text),trim=raw.trim();
   if(!trim){if(raw.length)pendingSpace=true;continue;}
   const startMs=Math.max(0,word.startTime*1000),endMs=Math.max(startMs+1,word.endTime*1000);
   words.push({text:trim,startMs,endMs,spaceBefore:pendingSpace||/^\s/.test(raw)});
   pendingSpace=/\s+$/u.test(raw);
  }
  const start=Math.max(0,line.startTime*1000),end=Math.max(start+20,line.endTime*1000),text=limitText(line.text);
  return {timeMs:start,durationMs:end-start,text,translation:'',words,keywordRanges:keywordColorRanges(text,wordColors)};
 });
}
