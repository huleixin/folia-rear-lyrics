import type {PixelSong,PixelEngineOptions} from './PixelJourneyAdapter.mjs';
export interface PixelEngine {canvas:HTMLCanvasElement;resize(width:number,height:number):void;setFont(stack:string):void;invalidate():void;draw(song:PixelSong,ms:number,options:PixelEngineOptions,pulse?:number,quiet?:boolean,transparent?:boolean,rearFit?:{left:number;top:number;width:number;height:number}):void;dispose():void}
export function createPixelEngine(host:HTMLElement):PixelEngine;
export const catalog:Readonly<{pixelDefaults:PixelEngineOptions;journeys:readonly string[];acts:readonly string[]}>;
