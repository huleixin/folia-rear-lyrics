import type {StageContext,StageFrame} from './stageContext';
import type {StageSize} from './stageRuntime';
import type {RearWorkshopContent} from './rearWorkshopLayout';
export interface SweetSettings {
    heartCount:number;density:number;stageLight:'on'|'off';textScale:number;
    bounce:number;decor:'on'|'off';nextLine:'on'|'off';
}
export function createSweetRenderer(canvas:HTMLCanvasElement,createSpriteCanvas:()=>HTMLCanvasElement):{
    render(context:StageContext,frame:StageFrame,size:StageSize,input:{fontName:string;settings:SweetSettings;rearReading?:RearWorkshopContent}):void;
    dispose():void;
};
