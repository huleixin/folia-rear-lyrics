export interface MoonfallWord {text:string;startMs:number;endMs:number;spaceBefore:boolean}
export interface MoonfallLine {timeMs:number;durationMs:number;text:string;translation:string;words:MoonfallWord[];keywordRanges:unknown[]}
export interface MoonfallCover {dominant:string;palette:string[]}
export type MoonfallOptions=Record<string,number|boolean>;
export interface MoonfallEngine {
 root:HTMLElement;canvas:HTMLCanvasElement;needsFrame:()=>boolean;setFont:(s:string)=>void;invalidateFonts:()=>void;setSettings:(draft:MoonfallOptions)=>void;
 update:(positionMs:number,playing:boolean,lines:readonly MoonfallLine[],first:number,title:string,cover?:MoonfallCover|null,pulse?:number,externalHostTime?:boolean)=>void;dispose:()=>void
}
export function createMoonfallEngine(host:HTMLElement,options:{draft:MoonfallOptions;fontStack?:string;maxDpr?:()=>number;rearContent?:(width:number,height:number)=>{left:number;top:number;right:number;bottom:number;width:number;height:number}|undefined}):MoonfallEngine;
