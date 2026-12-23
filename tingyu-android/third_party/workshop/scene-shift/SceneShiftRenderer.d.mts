import type {ProjectedLine} from './stageContext';
export interface SceneShiftInput {
    lyrics:readonly ProjectedLine[];duration:number|null;width:number;height:number;density:number;
    accent:string;fontStack:string;fontWeight:number;lyricsScale:number;showText:boolean;transparent:boolean;
    locale:string;wordColorOf:((text:string)=>string)|null;wordColorsKey:string;
    settings:Readonly<object>;time:number;still:boolean;staticLineIndex:number;
}
export function createSceneShiftAdapter(canvas:HTMLCanvasElement,onInvalidate?:()=>void):{
    render(input:SceneShiftInput):void; setHostCover(image:HTMLImageElement|null):void;clearFonts():void;dispose():void;
};
