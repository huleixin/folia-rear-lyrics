import { frameAt, indexLyrics } from './src/timeline.mjs';
import { createLyrics } from './src/lyrics.mjs';
import { createTicket } from './src/ticket.mjs';
import { createSky } from './src/scene/sky.mjs';
import { createPerformance } from './src/performance.mjs';
// Fixed, capability-limited Tingyu stage; no desktop player panel or ad-hoc live APIs.
import { settings } from './src/settings.mjs';

/** @typedef {import('../folium').FoliumClientApi} Folium */
/** @typedef {import('../folium').FoliumStageContext} StageContext */

/** @param {Folium} folium */
export default function activate(folium) {

  folium.registries.visualizers.register({
    id: 'stellar-stub',
    label: { 'zh-CN': '下一站，重逢', en: 'Next Stop: Reunion' },
    settings,

    mount: (container, ctx) => mount(folium, container, ctx),
  });
}

function palette(theme, fixed) {
  const day = theme.isDaylight ?? theme.isLight ?? false;
  const ink = day ? '#15213A' : '#F4F1E8';
  const gold = day ? '#865409' : '#F2C879';
  const silver = day ? '#415D77' : '#A3BCD6';
  return {
    day: !!day,
    ink: fixed ? ink : theme.primaryColor || ink,
    gold: fixed ? gold : theme.accentColor || gold,
    silver: fixed ? silver : theme.secondaryColor || silver,
    aqua: day ? '#067269' : '#84DED5', paper: day ? '#F6EFDE' : '#0B152A',
  };
}

/** @param {Folium} folium @param {HTMLElement} container @param {StageContext} ctx */
export function mount(folium, container, ctx) {
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;isolation:isolate;';
  root.dataset.workshopReunion='true';
  container.append(root);
  const content=document.createElement('div');content.className='reunion-safe-content';content.style.cssText='position:absolute;overflow:hidden;pointer-events:none;';root.append(content);
  const rows = indexLyrics(ctx.lines, line => Number.isFinite(line.endTime)?line.endTime:line.startTime+3);
  const lyrics = createLyrics(content, rows, ctx.song);
  const ticket = createTicket(content, rows);
  const sky = createSky(root, String(ctx.seed??''), rows);
  const show = createPerformance(ctx, rows);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const staticRow = ()=>ctx.staticMode ? rows.find(r => r.hostIndex === ctx.staticLineIndex) : null;
  let size, fullSize, options, display, colors, still, disposed = false, lastRow, dirty = true;

  function draw(t) {
    if (disposed || !size?.width || !size.height) return;
    if (ctx.staticMode) {const row=staticRow();t=row?(row.start+row.end)/2:0;}
    const frame = frameAt(rows, t, ctx.staticMode ? ctx.staticLineIndex : undefined);
    const rowKey = frame.count * 2 + Number(!!frame.current);
    if (dirty || rowKey !== lastRow) {
      const area = lyrics.layout(frame, size, display, options.upcoming, still);
      ticket.layout(size, area.ticketSpace);
      sky.layout(fullSize, display.showText && (frame.current || frame.next) ? {...area,x:area.x+size.x,right:area.right+size.x,y:area.y+size.y,bottom:area.bottom+size.y} : null, colors, Number(options.stars), options.world);
      lastRow = rowKey;
      dirty = false;
    }
    const fx = show.paint(t, options.source, still);
    sky.paint(fx, options.intensity === 'cinema', frame, t, still);
    ticket.paint(frame, t, fx, options.link, still, options.world);
    lyrics.paint(frame, t, fx, still);
  }

  function refresh() {
    if (disposed) return;
    const theme = ctx.getTheme();
    const surface = ctx.getSurface();
    display = ctx.getDisplay();
    options = ctx.getSettings();
    still = ctx.staticMode || reduced.matches || options.intensity === 'still';
    colors = palette(theme, options.palette === 'brass');
    for (const [key, value] of Object.entries(colors)) {
      if (typeof value === 'string') root.style.setProperty(`--${key}`, value);
    }
    root.style.fontFamily = folium.theme.resolveFontStack(theme);
    root.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 600));
    root.style.background = surface.transparent ? 'transparent'
      : theme.isDaylight ? '#F6F4EB' : 'radial-gradient(ellipse at 61% 46%,#172C44,#0B1222 70%,#060C18)';
    dirty = true;
    draw(ctx.lyricTime.get());
  }
  function resize({width,height}) {
    if(!(width>0&&height>0)) return;
    const surface=ctx.getSurface();
    const bounds=surface.safeArea??{left:0,top:0,width,height};
    const x=Math.max(0,Math.min(width-1,bounds.left)),y=Math.max(0,Math.min(height-1,bounds.top));
    const sw=Math.max(1,Math.min(width-x,bounds.width)),sh=Math.max(1,Math.min(height-y,bounds.height));
    const narrow=sw<760||sw<sh;
    const scale=narrow?Math.min(sw/960,sh/810):Math.min(sw/1920,sh/1080);
    size={width:sw,height:sh,narrow,scale,x,y};
    fullSize={width,height,narrow:width<760||width<height,scale:Math.min(width/960,height/810),dprLimit:surface.dprLimit??1};
    Object.assign(content.style,{left:`${x}px`,top:`${y}px`,width:`${sw}px`,height:`${sh}px`});
    refresh();
  }
  resize({ width: container.clientWidth, height: container.clientHeight });
  ctx.onResize(resize);
  ctx.onChange(refresh);
  if (!ctx.staticMode) ctx.onLyricTime(draw);

  reduced.addEventListener('change', refresh);
  // Host font-load invalidation drives onChange, no extra listeners.
  return () => {
    disposed = true;
    show.dispose();

    reduced.removeEventListener('change', refresh);

    root.remove();
  };
}
