/** Local reading rectangle for dedicated rear Workshop layouts. The caller has
 * already resolved the camera-safe viewport; do not subtract camera geometry
 * twice. Paint the decorative scene over the original full viewport. Only
 * lyrics (and subordinate text) use these bounds, reserving the observed host
 * clock and existing bottom interaction area without needing a private API.
 */
export interface RearWorkshopContent {
    left: number; top: number; width: number; height: number;
    right: number; bottom: number; centerX: number; centerY: number;
}
const positive = (value: number) => Number.isFinite(value) ? Math.max(1,value) : 1;
export type RearWorkshopLayoutHost = 'lsp' | 'app';
export function resolveRearWorkshopContent(rawWidth:number,rawHeight:number,host:RearWorkshopLayoutHost='lsp'):RearWorkshopContent {
    const width=positive(rawWidth),height=positive(rawHeight);
    // The physical rear screen is short; keep the full safe width for wrapped
    // text, and reserve top clock & bottom transient controls even when hidden.
    const side=Math.min(width*.12,Math.max(2,Math.min(width*.06,height*.08)));
    const top=height*(host==='lsp'?.19:.07),bottomMargin=height*.21;
    const right=width-side,bottom=height-bottomMargin;
    return {left:side,top,width:right-side,height:bottom-top,right,bottom,
        centerX:width/2,centerY:(top+bottom)/2};
}

/** Move the camera-safe content-only rect into full-panel paint coordinates.
 * The input has already been bounded by the host; preserve the camera offset
 * exactly once. Stage artwork paints the full physical viewport independently.
 */
export function resolveRearWorkshopContentForViewport(
    viewport:Readonly<{left:number;top:number;width:number;height:number}>,
    host:RearWorkshopLayoutHost='lsp'
):RearWorkshopContent {
    const x=Number.isFinite(viewport.left)?Math.max(0,viewport.left):0;
    const y=Number.isFinite(viewport.top)?Math.max(0,viewport.top):0;
    const local=resolveRearWorkshopContent(viewport.width,viewport.height,host);
    return {...local,left:local.left+x,top:local.top+y,right:local.right+x,bottom:local.bottom+y,
        centerX:local.centerX+x,centerY:local.centerY+y};
}

export function resolveRearWorkshopCanvasLayout(
    width: number,
    height: number,
    cameraSafe: Readonly<{left: number; top: number; width: number; height: number}>,
    host: RearWorkshopLayoutHost
) {
    const paint = {left: 0, top: 0, width, height};
    if (width < 1 || height < 1 || cameraSafe.width < 1 || cameraSafe.height < 1) {
        return {paint, reading: undefined, normalizedReading: undefined};
    }
    const reading = resolveRearWorkshopContentForViewport(cameraSafe, host);
    return {
        paint,
        reading,
        normalizedReading: {
            left: reading.left / width,
            top: reading.top / height,
            width: reading.width / width,
            height: reading.height / height,
        },
    };
}
