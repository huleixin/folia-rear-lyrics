// Synchronous per-renderer host binding, never exposed on window/globalThis.
export const layoutHost = {measureText:(text,size)=>String(text).length*size/2,lineHeight:(_f,_w,size)=>size,wordStarts:()=>[]};
