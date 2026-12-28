// SPDX-License-Identifier: AGPL-3.0-or-later
// Original lightweight Tingyu model-free pen-edge reveal. It does not predict linguistic stroke order.
// A moving diagonal brush front uncovers the actual current font's glyph shape; no separate glyph model,
// no licensed font data, no raster readback and no allocation during each letter's rendering.
export function drawMiroInk(ctx: CanvasRenderingContext2D, character: string, x: number, y: number, size: number, width: number, progress: number) {
    if (progress <= 0) return;
    if (progress >= 1) { ctx.fillText(character, x, y); return; }
    const pad = size * .18, span = Math.max(width, size * .25) + 2 * pad;
    const slope = size * .21;
    const edge = x - pad + progress * (span + slope);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x - pad, y - size * .85);
    ctx.lineTo(edge, y - size * .85);
    ctx.lineTo(edge - slope, y + size * .85);
    ctx.lineTo(x - pad, y + size * .85);
    ctx.closePath();
    ctx.clip();
    ctx.fillText(character, x, y);
    ctx.restore();
}
