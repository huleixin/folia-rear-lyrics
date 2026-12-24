import type { ProjectedLine, Scalar, StageContext, StageFrame } from '../stageContext';
import type { StageSize } from '../stageRuntime';
import { buildLineGraphemeTimeline, type GraphemeTiming } from '../../../../utils/lyrics/graphemeTiming';

// IronTime (锻火): deterministic, host-owned Canvas2D adaptation of the visual concept.
// Upstream reference: https://github.com/voidkio/iron-time/tree/9e9fa6c57e9ca1d9cbedf8ff7bb4b8b6d9272a27
// MIT Copyright (c) 2026 voidkio — see public/licenses/workshop/iron-time-MIT.txt.
// Original DOM/spring runtime and preview image are not included; the mobile painter
// uses lyric-clock functions, bounded particles, no external assets and no private APIs.

const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const scalar = (s: Readonly<Record<string, Scalar>>, k: string, fallback: number, low: number, high: number) =>
    typeof s[k] === 'number' && Number.isFinite(s[k]) ? clamp(s[k] as number, low, high) : fallback;
type Rgb = readonly [number, number, number];
const rgb = (v: unknown, fallback: Rgb): Rgb => {
    if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) return fallback;
    const n = parseInt(v.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
};
const blend = (a: Rgb, b: Rgb, n: number): Rgb => [
    Math.round(a[0] + (b[0] - a[0]) * n),
    Math.round(a[1] + (b[1] - a[1]) * n),
    Math.round(a[2] + (b[2] - a[2]) * n),
];
const color = (c: Rgb, a = 1) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(a).toFixed(3) + ')';
const luminance = (c: Rgb) => (c[0] * .2126 + c[1] * .7152 + c[2] * .0722) / 255;
const rand = (seed: number) => {
    let value = seed | 0;
    value ^= value >>> 16;
    value = Math.imul(value, 0x45d9f3b);
    value ^= value >>> 16;
    value = Math.imul(value, 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
};

const timingCache = new WeakMap<ProjectedLine, readonly GraphemeTiming[]>();
function timingsFor(line: ProjectedLine) {
    const previous = timingCache.get(line);
    if (previous) return previous;
    const timings = buildLineGraphemeTimeline({ fullText: line.text, startTime: line.startTime, endTime: line.endTime, words: [...line.words] });
    timingCache.set(line, timings);
    return timings;
}

interface PaintGlyph {
    timing: GraphemeTiming;
    x: number;
    y: number;
    size: number;
    seed: number;
}
interface Layout {
    glyphs: readonly PaintGlyph[];
    font: string;
    subtitleY: number;
    subtitleSize: number;
}

type SafeArea = StageSize['safeArea'];
const cached = new WeakMap<CanvasRenderingContext2D, { line: ProjectedLine; key: string; layout: Layout }>();

/** Resolve the line on the lyric clock, including a bounded first-syllable toss
 * before the next line and a brief rust/fall tail. No wall-clock/random state. */
export function selectIronLine(lines: readonly ProjectedLine[], frame: StageFrame): number {
    if (frame.lineIndex >= 0 && lines[frame.lineIndex]) return frame.lineIndex;
    let lo = 0, hi = lines.length;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (lines[mid].startTime <= frame.lyricTime) lo = mid + 1;
        else hi = mid;
    }
    if (lines[lo] && lines[lo].startTime - frame.lyricTime <= .54) return lo;
    if (lines[lo - 1] && frame.lyricTime - lines[lo - 1].endTime <= .34) return lo - 1;
    return -1;
}

function subtitleLines(context: StageContext, line: ProjectedLine): string[] {
    if (!context.appearance.showTranslation) return [];
    const mode = context.appearance.subtitleContentMode;
    const result: string[] = [];
    if ((mode === 'translation' || mode === 'both') && line.translation.trim()) result.push(line.translation);
    if ((mode === 'romanization' || mode === 'both') && line.romanization.trim() && (mode !== 'both' || line.romanization !== line.translation)) result.push(line.romanization);
    return result;
}

/** Layout only recalculates on a line/font/viewport/page change. Every glyph's
 * timing is retained, but very long lines display contiguous bounded pages on
 * narrow panels rather than shrinking the whole line below legibility. */
function layoutFor(ctx: CanvasRenderingContext2D, context: StageContext, line: ProjectedLine,
    frame: StageFrame, area: SafeArea, scale: number): Layout {
    const timing = timingsFor(line);
    const total = timing.length;
    const latin = !/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/u.test(line.text);
    // 2-3 bolder staggered CJK columns; longer Latin phrases use wider strings.
    let columns = latin ? (area.width / Math.max(1, area.height) > 1.2 ? 14 : 10) :
        (area.width / Math.max(1, area.height) > 1.8 ? 4 : 3);
    if (total <= 6 && !latin) columns = 2;
    const pageLimit = Math.max(columns, columns * (context.target === 'rear' ? 3 : 4));
    let active = 0;
    while (active + 1 < total && timing[active + 1].startTime <= frame.lyricTime) active++;
    const offset = Math.floor(active / pageLimit) * pageLimit;
    const subtitleCount = subtitleLines(context, line).length;
    const font = context.appearance.fontFamily || 'sans-serif';
    const weight = Math.min(900, Math.max(100, Math.round(context.appearance.fontWeight)));
    const fontStatus=typeof document!=='undefined'?document.fonts?.status:'loaded';
    const key = [area.left, area.top, area.width, area.height, scale, columns, offset, font, weight, fontStatus, subtitleCount, context.appearance.subtitleScale].join('|');
    const old = cached.get(ctx);
    if (old?.line === line && old.key === key) return old.layout;
    const page = timing.slice(offset, offset + pageLimit);
    const rows = Math.max(1, Math.ceil(page.length / columns));
    const subtitleSize = clamp(Math.min(area.width * .048, area.height * .082) * context.appearance.subtitleScale, 9, 38);
    const mainHeight = Math.max(1, area.height - (subtitleCount ? subtitleSize * (subtitleCount + 1) : 0));
    const maxGlyph = Math.min(area.width / (Math.min(columns, Math.max(1,page.length)) * (latin?.78:1.18)), mainHeight / (rows * 1.25));
    // Scale stays clamped to the safe rect. Stage-wide font preference changes
    // size, but never allows the glyphs to overlap the camera or system clock.
    const base = Math.max(1, maxGlyph * Math.min(1, .88 * scale));
    const glyphs: PaintGlyph[] = [];
    const rowHeight = Math.max(1, base * 1.18);
    const centerY = area.top + mainHeight * .5;
    let nextSeed = Math.round(line.startTime * 1000) ^ offset;
    for (let r = 0; r < rows; r++) {
        const row = page.slice(r * columns, (r + 1) * columns);
        const sizes = row.map(() => base * (.81 + rand(nextSeed++) * .19));
        let xWidths = row.map((g, i) => {
            ctx.font = weight + ' ' + sizes[i] + 'px ' + font;
            return Math.max(sizes[i] * .23, ctx.measureText(g.char).width) + base * .10;
        });
        const sum = xWidths.reduce((a,b) => a + b, 0);
        const fac = Math.min(1, area.width * .84 / Math.max(1,sum));
        if (fac < 1) {
            xWidths = xWidths.map(x => x * fac);
            for (let i = 0; i < sizes.length; i++) sizes[i] *= fac;
        }
        const width = xWidths.reduce((a,b) => a + b, 0);
        const stagger = (r % 2 ? -1 : 1) * Math.min((area.width * .84 - width) * .35, base * .12);
        let x = area.left + area.width * .5 - width * .5 + stagger;
        const y = centerY - (rows - 1) * rowHeight * .5 + r * rowHeight;
        for (let i = 0; i < row.length; i++) {
            const seed = (offset + r * columns + i + 1) * 13937 ^ Math.round(line.startTime * 1000);
            glyphs.push({timing: row[i], x: x + xWidths[i] * .5,
                y: y + (rand(seed + 1) - .5) * Math.min(base*.13, rowHeight-base),
                size: sizes[i], seed});
            x += xWidths[i];
        }
    }
    const result = { glyphs, font: weight + ' ', subtitleY: Math.min(area.top + mainHeight + subtitleSize * .42, centerY + (rows-1)*rowHeight*.5 + base*.7 + subtitleSize*.75), subtitleSize };
    cached.set(ctx, {line,key,layout:result});
    return result;
}

interface ForgeColors { primary: Rgb; hot: Rgb; cold: Rgb; accent: Rgb; edge: Rgb; subdued: Rgb }
function palette(context: StageContext, settings: Readonly<Record<string,Scalar>>, transparent: boolean): ForgeColors {
    const accent = rgb(settings.accentColor, [230,123,71]);
    const primary = rgb(context.appearance.theme.primary, [245,232,206]);
    const themeBg = rgb(context.appearance.theme.background, [23,21,27]);
    const bright = transparent && luminance(themeBg) > .58;
    return {
        primary: transparent ? primary : [245,224,174],
        hot: bright ? blend(accent,[78,27,10],.30) : blend(accent,[255,255,229],.88),
        cold: bright ? blend(accent,[62,52,44],.55) : blend(accent,[113,115,132],.78),
        accent,
        edge: bright ? [255,255,254] : [25,20,16],
        subdued: bright ? [62,48,44] : [214,174,133],
    };
}

/** Forge light and vignette cover the entire physical panel (including camera
 * cutout area); only lyric/particle content below is clipped to safeArea. */
function drawBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number, theme: string, p: ForgeColors, intensity: number) {
    const host = rgb(theme,[23,21,27]);
    const bg = ctx.createLinearGradient(0,0,width,height);
    bg.addColorStop(0, color(blend([33,25,29],host,.25)));
    bg.addColorStop(.47,color(blend([44,43,50],host,.30)));
    bg.addColorStop(1,color(blend([14,23,30],host,.18)));
    ctx.fillStyle=bg; ctx.fillRect(0,0,width,height);
    const glow=ctx.createRadialGradient(width*.48,height*.44,0,width*.48,height*.44,Math.max(width,height)*.65);
    glow.addColorStop(0,color(p.accent,.19+.14*intensity)); glow.addColorStop(.45,color(p.accent,.055+.04*intensity)); glow.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=glow; ctx.fillRect(0,0,width,height);
    const shade=ctx.createRadialGradient(width*.53,height*.48,Math.min(width,height)*.12,width*.53,height*.48,Math.max(width,height)*.79);
    shade.addColorStop(0,'rgba(0,0,0,0)'); shade.addColorStop(.62,'rgba(0,0,0,.08)'); shade.addColorStop(1,'rgba(0,0,0,.68)');
    ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);
}

function drawMetadata(ctx: CanvasRenderingContext2D, context: StageContext, area: SafeArea, p: ForgeColors) {
    ctx.save();
    ctx.textAlign='center';ctx.textBaseline='middle';
    const center=area.left+area.width*.5;
    const size=clamp(Math.min(area.width*.091,area.height*.16),12,48);
    ctx.font=String(context.appearance.fontWeight)+' '+size+'px '+context.appearance.fontFamily;
    ctx.fillStyle=color(p.primary,.92);ctx.fillText(context.track.title,center,area.top+area.height*.45,area.width*.88);
    const secondary=Math.max(9,size*.51);
    ctx.font='400 '+secondary+'px '+context.appearance.fontFamily;
    ctx.fillStyle=color(p.primary,.66);ctx.fillText(context.track.artist,center,area.top+area.height*.45+size*.84,area.width*.88);
    ctx.restore();
}

/** Deterministic sparks and two expansion rings are reconstructed from the
 * lyric strike age. Bounded by a per-frame budget; no stale particle arrays
 * survive pause/seek/song switches. Audio only scales existing motion when present. */
function drawImpact(ctx: CanvasRenderingContext2D, g: PaintGlyph, age: number, p: ForgeColors, strength: number, sparkCount:number) {
    if (age < 0 || age > .72 || strength <= 0) return;
    const k=age/.72, scale=g.size*Math.min(1.35,.5+strength*.65);
    const y=g.y+g.size*.37;
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    for(let ring=0;ring<2;ring++) {
        const t=(age-ring*.065)/.57;
        if(t<0||t>=1)continue;
        ctx.strokeStyle=color(ring===0?p.hot:p.accent,(1-t)*(ring===0?.75:.4)*Math.min(1,strength));
        ctx.lineWidth=Math.max(.7,(1-t)*scale*.021);
        const radius=scale*(.13+t*1.45);
        ctx.beginPath();ctx.ellipse(g.x,y,radius,radius*.26,0,0,Math.PI*2);ctx.stroke();
    }
    ctx.lineCap='round';
    for(let i=0;i<sparkCount;i++){
        const seed=g.seed+31*i;
        const angle=(rand(seed+2)*.84+.08)*Math.PI; // thrown above the anvil
        const travel=scale*(.72+rand(seed+3)*1.8);
        const speedX=Math.cos(angle)*travel, speedY=Math.sin(angle)*travel;
        const gravity=scale*2.6;
        const x=g.x+speedX*k, sy=y-speedY*k+gravity*k*k*.36;
        const trail=.035+rand(seed+4)*.08;
        ctx.strokeStyle=color(i%4===0?p.accent:p.hot,(1-k)*(.49+rand(seed+5)*.45));
        ctx.lineWidth=Math.max(.6,scale*(.014+rand(seed+6)*.012)*(1-.6*k));
        ctx.beginPath();ctx.moveTo(x-speedX*trail,sy+speedY*trail);ctx.lineTo(x,sy);ctx.stroke();
        if(k<.26&&i%3===0){ctx.fillStyle=color(p.hot,.78*(1-k));ctx.beginPath();ctx.arc(x,sy,Math.max(.7,scale*.017),0,Math.PI*2);ctx.fill();}
    }
    ctx.restore();
}

export function drawIronTime(ctx: CanvasRenderingContext2D, context: StageContext, frame: StageFrame,
    size: StageSize, settings: Readonly<Record<string,Scalar>>, _cover: CanvasImageSource|null): void {
    const {width,height,safeArea:area}=size;
    if (width<=0||height<=0||area.width<=0||area.height<=0) return;
    ctx.save();
    try {
        ctx.clearRect(0,0,width,height);
        const transparent=context.appearance.transparent||settings.transparentBackground===true;
        const intensity=scalar(settings,'intensity',100,0,150)/100;
        const scale=scalar(settings,'lyricScale',100,70,140)/100*context.appearance.lyricsScale;
        const density=scalar(settings,'sparkDensity',70,0,100)/100;
        const p=palette(context,settings,transparent);
        if(!transparent)drawBackdrop(ctx,width,height,context.appearance.theme.background,p,intensity);
        if(!context.appearance.showText)return;
        ctx.beginPath();ctx.rect(area.left,area.top,area.width,area.height);ctx.clip();
        const lineIndex=selectIronLine(context.lyrics,frame);
        const line=context.lyrics[lineIndex];
        if(!line){drawMetadata(ctx,context,area,p);return;}
        const layout=layoutFor(ctx,context,line,frame,area,scale);
        const staticMode=context.appearance.staticMode;
        const strength=staticMode?0:intensity*(frame.audio.available?(.83+.25*clamp(frame.audio.power??0)):1);
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
        // Count recent strikes, then budget particles uniformly. At most 96
        // fragments/low tier or 220/normal tier, independent of line length.
        const strikes=staticMode?[]:layout.glyphs.filter(g=>frame.lyricTime>=g.timing.startTime&&frame.lyricTime-g.timing.startTime<=.72&&!/^\s$/u.test(g.timing.char));
        const totalBudget=context.appearance.quality==='low'?96:220;
        const count=Math.max(0,Math.min(Math.floor((context.appearance.quality==='low'?18:32)*density*Math.min(1.5,strength)),Math.floor(totalBudget/Math.max(1,strikes.length))));
        for(const glyph of strikes)drawImpact(ctx,glyph,frame.lyricTime-glyph.timing.startTime,p,strength,count);
        for(const g of layout.glyphs){
            const char=g.timing.char;if(!char.trim())continue;
            const age=frame.lyricTime-g.timing.startTime;
            const sinceEnd=frame.lyricTime-g.timing.endTime;
            const tossWindow=Math.max(.10,Math.min(.48,g.timing.startTime-line.startTime+.40));
            const toss=clamp((age+tossWindow)/tossWindow);
            const predicted=staticMode?false:age<0;
            // Upcoming letters briefly rise, then a restrained compressed impact.
            // Far-future letters remain as faint cold outlines, preserving position
            // and making long phrases understandable in narrow rear viewports.
            const lift=predicted&&toss>0?g.size*(.62*(1-toss)-Math.sin(toss*Math.PI)*.24)*Math.min(1,strength):0;
            const decay=clamp(sinceEnd/.65);
            const impact=!staticMode&&age>=0?Math.exp(-Math.min(age,2)*9)*Math.sin(age*27)*.10*Math.min(1,strength):0;
            const tail=clamp((frame.lyricTime-line.endTime)/.35);
            const oxidized=staticMode?0:clamp(sinceEnd/Math.max(.8,line.endTime-g.timing.endTime+.2));
            const fallback=staticMode?0:tail*tail*g.size*.38;
            const fg=staticMode?p.primary:predicted?blend(p.cold,p.primary,.25*toss):blend(blend(p.hot,p.primary,decay),p.cold,oxidized*.62);
            const alpha=staticMode?1:predicted?(.32+toss*.47):(1-tail*.78);
            ctx.save();
            ctx.translate(g.x,g.y+lift+fallback);
            ctx.scale(1-impact*.6,1+impact);
            ctx.rotate(staticMode?0:(rand(g.seed)-.5)*.055*strength+(tail*(rand(g.seed+5)-.5)*.20));
            ctx.font=layout.font+g.size+'px '+context.appearance.fontFamily;
            ctx.lineWidth=Math.max(.7,g.size*.024);
            ctx.strokeStyle=color(p.edge,Math.min(.9,alpha*.83));
            if(transparent)ctx.strokeText(char,0,0,g.size*1.8);
            ctx.fillStyle=color(fg,alpha);
            if(!staticMode&&age>=0&&age<.35&&context.appearance.quality!=='low'){
                ctx.shadowColor=color(p.accent,.3+.24*(1-age/.35));ctx.shadowBlur=Math.min(12,g.size*.17)*Math.min(1,strength);
            }
            ctx.fillText(char,0,0,g.size*1.8);
            ctx.restore();
            // Oxidation flakes are tiny dark metal chips, only late in line.
            if(!staticMode&&oxidized>.72&&sinceEnd>.04&&tail>0&&density>0){
                const chips=context.appearance.quality==='low'?2:4;
                for(let j=0;j<chips;j++){
                    const seed=g.seed+(j+1)*71;
                    const t=tail, dx=(rand(seed)-.5)*g.size*t*.9, dy=g.size*(t*t+rand(seed+4)*t*.4);
                    const s=Math.max(.7,g.size*.055*(1-t*.5));
                    ctx.fillStyle=color(p.accent,(1-t)*.62*Math.min(1,density));
                    ctx.beginPath();ctx.moveTo(g.x+dx,g.y+dy);ctx.lineTo(g.x+dx+s,g.y+dy+s*.25);ctx.lineTo(g.x+dx-s*.15,g.y+dy+s);ctx.closePath();ctx.fill();
                }
            }
        }
        const subtitles=subtitleLines(context,line);
        if(subtitles.length){
            ctx.fillStyle=color(p.primary,.84);ctx.font='400 '+layout.subtitleSize+'px '+context.appearance.fontFamily;
            for(let i=0;i<subtitles.length;i++){
                if(transparent){ctx.lineWidth=1.6;ctx.strokeStyle=color(p.edge,.75);ctx.strokeText(subtitles[i],area.left+area.width*.5,layout.subtitleY+i*layout.subtitleSize*1.16,area.width*.9);}
                ctx.fillText(subtitles[i],area.left+area.width*.5,layout.subtitleY+i*layout.subtitleSize*1.16,area.width*.9);
            }
        }
    } finally { ctx.restore(); }
}
