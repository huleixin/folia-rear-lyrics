// src/utils/stageSurfaceFrame.ts
// Presentation readiness belongs to browser UI scheduling, outside the graphics-only RAF scope.
export function afterStageDomCommit(ready: () => void): () => void {
    const frame = requestAnimationFrame(ready);
    return () => cancelAnimationFrame(frame);
}
