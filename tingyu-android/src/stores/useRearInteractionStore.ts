import type { RearQuality } from '../utils/stagePowerPolicy';
import {create} from 'zustand';
import {persist} from 'zustand/middleware';

// src/stores/useRearInteractionStore.ts
// Functional preference shared by both rear backends, independent of visual profiles.
export const useRearInteractionStore=create<{quality:RearQuality;setQuality:(value:RearQuality)=>void;tapControls:boolean;toggle:()=>void}>()(persist(set=>({
    quality:"auto", setQuality:quality=>set({quality}),
    tapControls:true,
    toggle:()=>set(state=>({tapControls:!state.tapControls})),
}),{name:'tingyu-rear-interaction',partialize:state=>({tapControls:state.tapControls,quality:state.quality})}));
