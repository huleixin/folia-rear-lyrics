// The native host already excludes the cameras. The adapter adds clock/bottom space once.
// Backgrounds keep the physical viewport; engines use this rectangle only for reading content.
export function readingBounds(ctx, width, height) {
  const w = Math.max(1, width), h = Math.max(1, height), r = ctx.getSurface?.().safeArea;
  const left = Math.max(0, Math.min(w - 1, Number(r?.left) || 0));
  const top = Math.max(0, Math.min(h - 1, Number(r?.top) || 0));
  return {left, top, width: Math.max(1, Math.min(w - left, Number(r?.width) || w)),
    height: Math.max(1, Math.min(h - top, Number(r?.height) || h))};
}
export function placeReadingLayer(node, bounds) {
  node.dataset.workshopReading = 'true';
  Object.assign(node.style, {inset:'auto',left:bounds.left+'px',top:bounds.top+'px',
    width:bounds.width+'px',height:bounds.height+'px',boxSizing:'border-box'});
}
