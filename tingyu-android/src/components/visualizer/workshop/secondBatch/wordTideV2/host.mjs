// Synchronous per-renderer host binding, never exposed on window/globalThis.
export const layoutHost = {measureText:(text,size)=>String(text).length*size/2,lineHeight:(_f,_w,size)=>size,wordStarts:()=>[]};

/** Keep metrics scoped to one synchronous draw. Restore on early return, failure or nested draw,
 * rather than retaining the last renderer's measurement canvas and track state in a module. */
export function withHostMetrics(directorHost,bind,draw){
    const measure=layoutHost.measureText,line=layoutHost.lineHeight,words=layoutHost.wordStarts;
    const directorMeasure=directorHost.measureText,directorLine=directorHost.lineHeight;
    try{bind();return draw();}
    finally{
        layoutHost.measureText=measure;layoutHost.lineHeight=line;layoutHost.wordStarts=words;
        directorHost.measureText=directorMeasure;directorHost.lineHeight=directorLine;
    }
}
