import React from 'react';
import {useMotionValue} from 'framer-motion';
import type {VisualizerSharedProps} from '../../definition';
import ThirdBatchStage,{fixedThirdDescriptor} from './ThirdBatchStage';
import type {ThirdBatchId} from './loaders';
// LSP fixed-default path uses the same original painter after exact native receipt verification.
export default function FixedThirdBatch({id,mode,onFixedReady,onFixedError,...props}:VisualizerSharedProps&{id:ThirdBatchId;mode:string;onFixedReady?:()=>void;onFixedError?:()=>void}){
 const fallback=useMotionValue(0);
 return <ThirdBatchStage {...props} currentTime={props.currentTime??fallback} descriptor={fixedThirdDescriptor(id)} enabled={true} trackInstance={String(props.seed??`${props.songTitle}|${props.songArtist}`)} fixedMode={mode} onSurfaceReady={onFixedReady} onSurfaceError={onFixedError}/>;
}
