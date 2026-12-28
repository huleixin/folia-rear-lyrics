import type {Line} from '../../../../types';
import {buildWordColorRanges} from '../../wordColoring';
import {segmentLyricWords} from '../../../../utils/lyrics/wordSegmentation';
import {resolveThemeFontStack,resolveThemeTranslationFontStack,resolveThemeFontWeight} from '../../../../utils/fontStacks';
// Small local compatibility surface for statically reviewed painters; never exposed to packages.
export type ReviewedEntry={mount:(container:HTMLElement,context:any)=>void|(()=>void);settings?:unknown;hostLayers?:{subtitles?:boolean}};
export interface ReviewedHost {
 registries:{visualizers:{register(entry:ReviewedEntry):void};commands:{register(entry:unknown):void}};
 [key:string]:any;
}
export function createReviewedHost(register:(entry:ReviewedEntry)=>void,getTheme:()=>any):ReviewedHost {
 return {
  env:{context:'preview'},host:{folium:{minor:10},folia:'0.8.0'},
  registries:{visualizers:{register},commands:{register:()=>{}}},
  log:{info:()=>{},warn:()=>{},error:()=>{}},
  events:{on:()=>()=>{}},
  theme:{
   resolveFontStack:()=>resolveThemeFontStack(getTheme()),
   resolveTranslationFontStack:()=>resolveThemeTranslationFontStack(getTheme()),
   resolveFontWeight:(_theme:unknown,fallback:number)=>resolveThemeFontWeight(getTheme(),fallback),
  },
  lyrics:{buildWordColorRanges,segmentWords:(line:Pick<Line,'fullText'|'wordSegments'|'autoWordSegments'>)=>segmentLyricWords(line)},
 };
}
