import {useEffect,useRef,useState} from 'react';
import {useMotionValueEvent,type MotionValue} from 'framer-motion';
import type {VisualizerMode} from '../../types';
import {findPreviewPlaceholderLineIndex,getPreviewPlaceholderStartOffset,type PreviewPlaceholder} from './PreviewPlaceholder';

// Avoid dispatching a React update every animation frame. The motion value still
// advances at the original rate; the discrete React state changes only at line boundaries.
export function usePreviewLineIndex(currentTime:MotionValue<number>,placeholder:PreviewPlaceholder,mode:VisualizerMode) {
    const [index,setIndex]=useState(()=>findPreviewPlaceholderLineIndex(placeholder.lines,0));
    const previous=useRef(index);
    useEffect(()=>{
        const offset=getPreviewPlaceholderStartOffset(mode,placeholder.loopDuration);
        const next=findPreviewPlaceholderLineIndex(placeholder.lines,offset);
        previous.current=next;
        setIndex(next);
    },[placeholder,mode]);
    useMotionValueEvent(currentTime,'change',latest=>{
        const next=findPreviewPlaceholderLineIndex(placeholder.lines,latest);
        if(previous.current===next)return;
        previous.current=next;
        setIndex(next);
    });
    return index;
}
