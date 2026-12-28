import { clamp } from './timeline.mjs';

function svg(parent, tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}
const brass = 'var(--gold)', aqua = 'var(--aqua)';
const number = n => String(n).padStart(2, '0');
let nextTicket = 0;

function clockFace(panel) {
  const face = svg(panel, 'g', { transform: 'translate(105 275)', opacity: 0 });
  svg(face, 'path', { d: 'M0 -88A88 88 0 0 0 0 88M0 -62A62 62 0 0 0 0 62M0 -64V64', opacity: 0.7 });
  for (let i = 0; i <= 24; i++) {
    svg(face, 'path', { d: i % 4 ? 'M0 -87v4' : 'M0 -88v8', transform: `rotate(${-7.5 * i})` });
  }
  const hand = svg(face, 'path', { d: 'M0 10L-2 -48L0 -68L2 -48Z', fill: '#ffb57a' });
  svg(face, 'path', { d: 'M0 -6L6 0L0 6L-6 0Z', fill: '#ffb57a' });
  return { face, hand };
}

function cloudPath(start, y0, y1) {
  const mid = (y0 + y1) / 2;
  return `M${start} ${y0}Q28 ${y0} 33 ${mid - 17}
    c-18 -1 -18 23 -3 23c12 0 12 -14 4 -14c-5 0 -6 6 -2 7
    M33 ${mid - 17}c4 -19 35 -12 27 6c-5 12 -22 5 -15 -3c3 -3 8 0 5 3
    M30 ${mid + 6}c-2 16 20 19 24 6c4 -12 -13 -14 -12 -4c0 4 6 5 6 1
    M39 ${mid + 18}Q20 ${y1} 62 ${y1}`;
}

export function createTicket(root, rows) {
  const paper = svg(root, 'svg', { 'aria-hidden': true, fill: 'none', stroke: brass, 'stroke-width': 1.5 });
  paper.style.cssText = 'position:absolute;overflow:visible;will-change:transform;--gold:#ffe3a1;--aqua:#8af8f2;--silver:#fff0c8;filter:drop-shadow(0 6px 10px #080c2340);';
  const id = `reunion-corner-${++nextTicket}`;
  const clip = svg(svg(paper, 'defs', {}), 'clipPath', { id });
  // Share the curved edge between the cutout and the paper back, in corner-local coordinates.
  const edge = 'M0 -30Q-4 -6 -34 0';
  const mask = svg(clip, 'path', { d: `${edge}V20H-400V-850H40V-30Z` });
  const gilt = '#d6c4a1', enamel = '#1a3947', ribbon = '#397d80';
  const panel = svg(paper, 'g', {});
  const trim = svg(panel, 'g', { 'clip-path': `url(#${id})` });
  const cut = 'M-24 11L-14 1H57a19 19 0 0 0 38 0H166L176 11V106a12 12 0 0 0 0 24V414a12 12 0 0 0 0 24V475L166 485H95a19 19 0 0 0-38 0H-14L-24 475V438a12 12 0 0 0 0-24V130a12 12 0 0 0 0-24Z';
  svg(trim, 'path', { d: cut, fill: gilt, 'stroke-width': 3 });
  svg(trim, 'path', { d: 'M-18 14L-10 7H51Q57 28 76 28T101 7H162L170 14V101L158 111H-6L-18 101Z', fill: ribbon });
  svg(trim, 'path', { d: 'M-16 138L-3 125H155L168 138V405L155 419H-3L-16 405Z', fill: enamel });
  svg(trim, 'path', { d: 'M-9 144L3 132H149L161 144V400L149 412H3L-9 400Z', opacity: 0.74 });
  svg(trim, 'path', { d: 'M-10 118H162M-10 426H162', stroke: '#925241', 'stroke-dasharray': '4 4' });
  for (const mirror of ['', 'translate(152) scale(-1 1)']) {
    const side = svg(trim, 'g', { transform: mirror });
    svg(side, 'path', { d: 'M0 22H48V24H0ZM0 32H36V35H0ZM1 44H24V47H1Z', fill:gilt,stroke:'none' });
    svg(side, 'path', { d: 'M1 83H40M11 77H33M12 89H30M9 155V247M9 296V389M3 271L9 254L15 271L9 288Z', fill: gilt });
    svg(side, 'path', { d: 'M-17 442L-5 434H14V478H-9L-17 470Z', fill: ribbon });
  }
  svg(trim, 'path', { d:'M67 47a9 9 0 1 0 18 0a9 9 0 1 0 -18 0m-6 15h30',fill:'none',stroke:'#fff9ce', 'stroke-width':2 });
  for (let i = 0; i < 38; i++) {
    svg(trim, 'path', { d: `M${23 + i * 2.85} 438v17`, stroke: '#533541', 'stroke-width': [1, 2.4, 1.6, 0.6, 2][i % 5] });
  }
  const serial = svg(trim, 'text', { x: 76, y: 83, 'dominant-baseline': 'central', 'text-anchor': 'middle',
    'font-family': 'Georgia,serif', 'font-size': 46, 'font-weight': 600, fill: '#fff6d2', stroke: 'none' });
  const corner = svg(trim, 'g', { stroke: 'none' });
  svg(corner, 'path', { d: `${edge}Q-18 -8 -27 -23Q-9 -17 0 -30Z`, fill: '#582c36', opacity: 0.27 });
  svg(corner, 'path', { d: `${edge}Q-17 -6 -22 -19Q-7 -15 0 -30Z`, fill: '#f6dfb2' });
  const track = svg(trim, 'path', { stroke: 'var(--silver)', opacity: 0.52, 'stroke-width': 1 });
  const chart = svg(panel, 'path', { stroke: 'var(--silver)', opacity: 0.65 });
  const arc = svg(panel, 'path', { stroke: aqua, 'stroke-width': 2.7, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': 1 });
  const holes = svg(panel, 'g', {});
  const oldNumber = svg(panel, 'text', { x: 110, y: 139, 'text-anchor': 'middle', 'font-size': 16, stroke: 'none', fill: aqua });
  let narrow, limit, previous, pins, rings, lingering, clock, twinkling = false;
  let curlSteps, lastLift;

  function layout(size, space) {
    narrow = size.narrow;
    limit = narrow ? 5 : 8;
    const { width: w, height: h } = size;
    const s = narrow ? Math.min(w * 0.68 / 486, space * 0.72 / 202, h * 0.16 / 202)
      : Math.min(w * 0.112 / 202, h * 0.48 / 486);
    const width = s * (narrow ? 486 : 202), height = s * (narrow ? 202 : 486);
    // Changing the SVG clip invalidates the entire ticket. Step the 34-unit edge in half pixels.
    curlSteps = Math.max(1, Math.ceil(34 * s * (window.devicePixelRatio || 1) * 2));
    paper.setAttribute('viewBox', narrow ? '0 0 486 202' : '-25 0 202 486');
    panel.setAttribute('transform', narrow ? 'translate(0 177) rotate(-90)' : '');
    paper.style.transformOrigin = narrow ? '8% 50%' : '50% 7%';
    serial.setAttribute('transform', narrow ? 'translate(0 -3) rotate(90 76 83)' : '');
    oldNumber.setAttribute('transform', narrow ? 'rotate(90 110 139)' : '');
    Object.assign(paper.style, { width: `${width}px`, height: `${height}px`,
      left: `${narrow ? w * 0.08 : w * 0.11 - width / 2}px`, top: `${narrow ? space - height - h * 0.04 : h * 0.475 - height / 2}px`,
      display: rows.length && space > 0 && s > 0.14 ? 'block' : 'none' });
    track.setAttribute('d', Array.from({ length: limit }, (_, i) => `M27 ${slot(i)}h8M117 ${slot(i)}h8`).join(''));
    previous = null;
  }
  const slot = i => 151 + 248 * i / (limit - 1);

  function rebuild(frame, link, cloud) {
    holes.replaceChildren();
    if (clock) clock.unfold = undefined;
    arc.removeAttribute('transform');
    const { count, current } = frame;
    const last = current ? count : count - 1;
    const first = Math.max(0, last - limit + 1);
    const lastSung = rows[count - 1];
    // A brief echo on the following line, computed from the score even on direct seeks.
    lingering = !cloud && link && current && current.old === undefined && lastSung?.old !== undefined
      && current.start === lastSung.end && lastSung.old >= first;
    const old = link ? (lingering ? lastSung.old : current?.old) : undefined;
    const offscreen = old !== undefined && old < first;
    serial.textContent = last >= 0 ? number(last + 1) : '';
    oldNumber.textContent = offscreen ? number(old + 1) : '';
    serial.setAttribute('font-size', narrow ? (last >= 99 ? 23 : 32) : (last >= 99 ? 34 : 46));
    const points = [];
    pins = [];
    rings = svg(holes, 'g', { stroke: aqua, 'stroke-width': 1.6 });
    for (let i = first; i <= last; i++) {
      const y = slot(i - first), active = i === count;
      points.push(`76 ${y}`);
      const circle = svg(holes, 'circle', { cx: 76, cy: y, r: active ? 9 : 6.5,
        stroke: brass, 'stroke-width': active ? 2.6 : 1, fill: active ? 'none' : brass });
      if (active || (i === old && !lingering)) circle.style.filter = 'drop-shadow(0 0 5px var(--gold))';
      pins.push(circle);
      if (old !== undefined && (i === (lingering ? count - 1 : count) || i === old)) svg(rings, 'circle', { cx: 76, cy: y, r: 14 });
    }
    chart.setAttribute('d', points.length > 1 ? `M${points.join('L')}` : '');
    if (old === undefined) {
      arc.setAttribute('d', '');
      return;
    }
    const y0 = offscreen ? 131 : slot(old - first), y1 = slot(last - first - Number(lingering));
    if (offscreen) svg(rings, 'circle', { cx: 76, cy: y0, r: 5, fill: brass });
    const start = offscreen ? 70 : 62;
    arc.setAttribute('d', cloud ? cloudPath(start, y0, y1) : `M${start} ${y0}C16 ${y0} 16 ${y1} 62 ${y1}`);
  }

  function paint(frame, t, fx, link, still, world) {
    if (paper.style.display === 'none') return;
    const { count, current, next, elapsed, rapid } = frame;
    const cloud = world === 'cloud-harbor';
    const key = `${count}:${!!current}:${link}:${world}:${still}:${still && fx.finale}`;
    if (previous !== key) {
      rebuild(frame, link, cloud);
      previous = key;
    } else if (still) return;
    const intro = !still && !count && !current && next?.start >= 1 ? clamp(t / 0.75) : 1;
    const out = 1 - clamp((fx.finale - 0.32) / 0.3);
    // Reserve the dial for actual interludes, not breaths, the intro or the outro.
    const gap = next && !current && count ? next.start - rows[count - 1].end : 0;
    const dial = world === 'clock-city' && !still && gap >= 1.5;
    const stars = !dial && !still && !current && count ? clamp((elapsed - 1.5) / 0.6) : 0;
    paper.style.opacity = String(intro * out);
    const wind = fx.travel;
    const angle = 0.32 * Math.sin(wind * 1.8);
    paper.style.transform = still ? 'none' : `translateX(${(intro - 1) * 24}%) rotate(${angle}deg)`;
    const lift = 0.88 + 0.14 * Math.sin(wind * 2.5) + 0.06 * Math.sin(wind * 4.1) + fx.burst * 0.12;
    const step = still ? 0.8 : Math.round(lift * curlSteps) / curlSteps;
    if (step !== lastLift) {
      const curl = `translate(176 485) scale(${step})`;
      mask.setAttribute('transform', curl);
      corner.setAttribute('transform', curl);
      lastLift = step;
    }
    trim.style.opacity = String(1 - stars * clamp(fx.finale / 0.32));
    chart.style.opacity = String(stars * 0.75);
    if (lingering) {
      arc.style.strokeDashoffset = '0';
      arc.style.opacity = rings.style.opacity = String(still || rapid ? 0 : 1 - clamp(elapsed / 0.45));
    } else if (link && current?.old !== undefined) {
      const move = !still && !rapid;
      const span = current.end - current.start;
      const fold = cloud && move ? clamp(1 - (current.end - t) / Math.min(0.55, span * 0.3)) ** 2 : 0;
      if (fold) arc.setAttribute('transform', `translate(${12 * fold} 0) scale(${1 - fold} 1)`);
      else arc.removeAttribute('transform');
      arc.style.opacity = String(1 - fold);
      rings.style.opacity = String((move ? clamp(elapsed / 0.12) : 1) * (1 - fold));
      const draw = cloud ? Math.min(1.08, span * 0.5) : 0.3;
      arc.style.strokeDashoffset = String(move ? 1 - clamp((elapsed - 0.12) / draw) : 0);
    }
    if (dial) {
      clock ??= clockFace(panel);
      const unfold = 1 - (1 - clamp(elapsed / 0.72)) ** 3;
      clock.hand.setAttribute('transform', `rotate(${-180 * clamp(elapsed / gap)})`);
      if (clock.unfold !== unfold) {
        clock.unfold = unfold;
        clock.face.setAttribute('opacity', String(unfold));
        track.style.opacity = String(0.52 * (1 - unfold));
        pins.forEach((pin, i) => {
          const a = pins.length === 1 ? Math.PI / 2 : Math.PI * i / (pins.length - 1);
          pin.setAttribute('cx', String(76 + (29 - 74 * Math.sin(a)) * unfold));
          pin.setAttribute('cy', String(slot(i) * (1 - unfold) + (275 - 74 * Math.cos(a)) * unfold));
        });
      }
    } else if (clock) {
      clock.face.remove();
      clock = null;
      track.style.opacity = '';
    }
    if (!stars && !twinkling) return;
    twinkling = stars > 0;
    pins.forEach((pin, i) => {
      const twinkle = stars * (0.5 + 0.5 * Math.cos((elapsed - 1.5 - i * 0.25) * 4));
      pin.style.opacity = String(1 - 0.4 * stars + 0.4 * twinkle);
    });
  }
  return { layout, paint };
}
