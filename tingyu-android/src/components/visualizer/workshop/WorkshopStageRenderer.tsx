import React from 'react';
import type {VisualizerSharedProps} from '../definition';
import {isThirdBatchDescriptor} from './stageContext';
import {isGeometryDescriptor,isSweetDescriptor,isSceneShiftDescriptor,isPixelDescriptor,isMoonfallDescriptor,isSecondBatchDescriptor,type RuntimeDescriptor,type WorkshopFontLoader,type SweetRuntimeDescriptor} from './stageContext';
import {loadWorkshopFont,loadRearWorkshopFont} from '../../../services/stageWorkshopBridge';
const Geometry=React.lazy(()=>import('./WorkshopGeometryStage'));
const Sweet=React.lazy(()=>import('./SweetLyricsStage'));
const SceneShift=React.lazy(()=>import('./SceneShiftStage'));
const Pixel=React.lazy(()=>import('./PixelJourneyStage'));
const Moonfall=React.lazy(()=>import('./MoonfallStage'));
const SecondBatch=React.lazy(()=>import('./secondBatch/SecondBatchStage'));
const ThirdBatch=React.lazy(()=>import('./thirdBatch/ThirdBatchStage'));

import type {WorkshopFrameDriver} from './stageRuntime';

export interface WorkshopStageProps extends VisualizerSharedProps {
    descriptor:RuntimeDescriptor; enabled:boolean; trackInstance:string; duration?:number;
    frameDriver?:WorkshopFrameDriver;
    surfaceRequest?:number; onSurfaceReady?:()=>void; onSurfaceError?:()=>void;
    loadFont?:WorkshopFontLoader;
    verifyFont?: (bytes:ArrayBuffer,descriptor:SweetRuntimeDescriptor)=>Promise<boolean>;
}
/** Only built-in audited renderers. Signed data is never an import path or code. */
export default function WorkshopStageRenderer({descriptor,loadFont,...props}:WorkshopStageProps){
    if(isThirdBatchDescriptor(descriptor))return <ThirdBatch {...props} descriptor={descriptor}/>;
    if(isGeometryDescriptor(descriptor))return <Geometry {...props} descriptor={descriptor}/>;
    if(isSweetDescriptor(descriptor))return <Sweet {...props} descriptor={descriptor} loadFont={loadFont??(descriptor.target==='rear'&&location.origin==='https://rear.folia.local'?loadRearWorkshopFont:loadWorkshopFont)}/>;
    if(isSceneShiftDescriptor(descriptor))return <SceneShift {...props} descriptor={descriptor}/>;
    if(isPixelDescriptor(descriptor))return <Pixel {...props} descriptor={descriptor}/>;
    if(isMoonfallDescriptor(descriptor))return <Moonfall {...props} descriptor={descriptor}/>;
    if(isSecondBatchDescriptor(descriptor))return <SecondBatch {...props} descriptor={descriptor}/>;
    return null;
}
