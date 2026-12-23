import type {ProjectedLine} from './stageContext';
import type {RearWorkshopContent} from './rearWorkshopLayout';
export interface SceneShiftInput {
    lyrics:readonly ProjectedLine[];duration:number|null;width:number;height:number;density:number;
    accent:string;fontStack:string;fontWeight:number;lyricsScale:number;showText:boolean;transparent:boolean;hostOverlay?:boolean;rearReading?:RearWorkshopContent;rearClip?:{left:number;top:number;width:number;height:number};
    locale:string;wordColorOf:((text:string)=>string)|null;wordColorsKey:string;
    settings:Readonly<object>;time:number;still:boolean;staticLineIndex:number;
}
export function createSceneShiftAdapter(canvas:HTMLCanvasElement,onInvalidate?:()=>void,host?:{composited?:boolean}):{
    render(input:SceneShiftInput):{phase:'no-lyrics'|'prelude'|'interlude'|'lyrics';transparent:boolean;firstLyricTime:number|null;sections:number}|null; setHostCover(image:HTMLImageElement|null):void;clearFonts():void;dispose():void;
};
