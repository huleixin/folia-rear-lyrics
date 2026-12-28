import { frameAt, indexLyrics } from './src/timeline.mjs';
import { createLyrics } from './src/lyrics.mjs';
import { createTicket } from './src/ticket.mjs';
import { createSky } from './src/scene/sky.mjs';
import { createPerformance } from './src/performance.mjs';
import { createBook, mountPanel, settings } from './src/settings.mjs';

/** @typedef {import('../folium').FoliumClientApi} Folium */
/** @typedef {import('../folium').FoliumStageContext} StageContext */

/** @param {Folium} folium */
export default function activate(folium) {
  const book = createBook();
  if (folium.env.context === 'main') {
    folium.events.on('playback.songChanged', () => book.songChanged());
    folium.registries.playerPanelTabs.register({
      id: 'timetable', icon: 'tickets', label: { 'zh-CN': '单曲时间表', en: 'Timetable' },
      mount: (container, ctx) => mountPanel(folium, container, ctx, book),
    });
  }
  folium.registries.visualizers.register({
    id: 'reunion',
    label: { 'zh-CN': '下一站，重逢', en: 'Next Stop: Reunion' },
    settings,

    mount: (container, ctx) => mount(folium, container, ctx, book),
  });
}

function palette(theme, fixed) {
  const day = theme.isDaylight;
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
export function mount(folium, container, ctx, book) {
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;isolation:isolate;';
  container.append(root);
  const rows = indexLyrics(ctx.lines, line => folium.lyrics.getLineRenderEndTime(line));
  const lyrics = createLyrics(root, rows, ctx.song);
  const ticket = createTicket(root, rows);
  const sky = createSky(root, ctx.seed, rows);
  const live = folium.env.context === 'main' && !ctx.isPreview && !ctx.staticMode;
  const show = createPerformance(folium, ctx, rows, book, live, refresh);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const staticRow = ctx.staticMode ? rows.find(r => r.hostIndex === ctx.staticLineIndex) : null;
  let size, options, display, colors, still, disposed = false, lastRow, dirty = true;

  function draw(t) {
    if (disposed || !size?.width || !size.height) return;
    if (ctx.staticMode) t = staticRow ? (staticRow.start + staticRow.end) / 2 : 0;
    const frame = frameAt(rows, t, ctx.staticMode ? ctx.staticLineIndex : undefined);
    const rowKey = frame.count * 2 + Number(!!frame.current);
    if (dirty || rowKey !== lastRow) {
      const area = lyrics.layout(frame, size, display, options.upcoming, still);
      ticket.layout(size, area.ticketSpace);
      sky.layout(size, display.showText && (frame.current || frame.next) ? area : null, colors, Number(options.stars), options.world);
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
    root.style.background = surface.transparent || surface.hostBackground ? 'transparent'
      : theme.isDaylight ? '#F6F4EB' : 'radial-gradient(ellipse at 61% 46%,#172C44,#0B1222 70%,#060C18)';
    dirty = true;
    draw(ctx.lyricTime.get());
  }
  function resize({ width, height }) {
    const narrow = width < 760 || width < height;
    const scale = narrow ? Math.min(width / 960, height / 810) : Math.min(width / 1920, height / 1080);
    size = { width, height, narrow, scale };
    refresh();
  }
  resize({ width: container.clientWidth, height: container.clientHeight });
  ctx.onResize(resize);
  ctx.onChange(refresh);
  if (!ctx.staticMode) ctx.onLyricTime(draw);
  const unsubscribe = live ? book.subscribe(refresh) : null;
  reduced.addEventListener('change', refresh);
  document.fonts.addEventListener('loadingdone', refresh);
  return () => {
    disposed = true;
    show.dispose();
    unsubscribe?.();
    reduced.removeEventListener('change', refresh);
    document.fonts.removeEventListener('loadingdone', refresh);
    root.remove();
  };
}
