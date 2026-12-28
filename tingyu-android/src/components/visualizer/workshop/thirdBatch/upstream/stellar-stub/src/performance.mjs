import { beatPulse, findSections, schedule } from './sections.mjs';
import { clamp } from './timeline.mjs';

// Sample at 10 Hz of playback, not at the display's refresh rate.
export function energyMeter() {
  const samples = [];
  let last = -Infinity, since, boost, baseline, cooldown = 0, distance = 0;
  return (t, power) => {
    if (t < last || t - last > 0.5) {
      samples.length = 0;
      since = boost = undefined;
      cooldown = distance = 0;
    } else if (boost !== undefined) distance += (t - last) * 0.4;
    last = t;
    if (samples.length && t - samples.at(-1).t < 0.099) return distance;
    samples.push({ t, power });
    while (samples[1]?.t <= t - 10) samples.shift();
    if (t - samples[0].t < 10 || t < cooldown) return distance;
    let recent = 0, past = 0, n = 0;
    for (const sample of samples) {
      if (sample.t > t - 2) { recent += sample.power; n++; }
      else past += sample.power;
    }
    recent /= n;
    if (boost !== undefined) {
      if (recent < baseline * 1.15 || t - boost >= 6) {
        cooldown = t + 8;
        since = boost = undefined;
      }
    } else {
      baseline = past / (samples.length - n);
      if (recent > 0.15 && recent > baseline * 1.5) {
        since ??= t;
        if (t - since >= 1) boost = t;
      } else since = undefined;
    }
    return distance;
  };
}

// Integrated extra travel stays continuous at both ends and is reproducible after seeking.
export function effects(entries, t, pulse = 0) {
  let charge = 0, phase = 1, burst = 0, light = pulse * 0.12, travel = t, active = null;
  for (const entry of entries) {
    const { start, end, action, cross, fall } = entry;
    if (t < start - entry.charge) break;
    if (action === 'warp') {
      const dt = Math.min(t, end) - start;
      const fade = Math.max(0, dt - (end - start - fall));
      travel += Math.max(0, dt - fade * fade / (2 * fall)) * 1.5;
    }
    if (t >= end) continue;
    active = entry;
    if (t < start) charge = 1 - (start - t) / entry.charge;
    else {
      light += (action === 'cruise' ? 0.32 : 0.85) * clamp((end - t) / fall);
      if (cross && t < start + cross) {
        phase = (t - start) / cross;
        burst = Math.sin(Math.PI * phase);
      }
    }
    break;
  }
  return { charge, phase, burst, light, travel, active, finale: 0 };
}

// The last five audio seconds, shortened if the final lyric finishes later.
// An instrumental gap must never stand in for the end of the score.
export function finaleAt(last, lyricTime, audioTime, duration) {
  if (!(duration > 0) || !Number.isFinite(duration)) return 0;
  const elapsed = lyricTime - (last?.end ?? 0);
  if (elapsed < 0) return 0;
  const remaining = duration - audioTime;
  if (remaining <= 0) return 1;
  return clamp(1 - remaining / Math.min(5, elapsed + remaining));
}

// Mobile fixed stage reads only the host-provided score/clock/energy.
export function createPerformance(ctx,rows) {
    const sections=findSections(rows);let entries=[], mode, last=-Infinity, meter=energyMeter(), duration=-1;
    return {paint(t,source,still){
      if(t<last-.05||t-last>1.0)meter=energyMeter();last=t;
      if(mode!==source||duration!==ctx.getDuration()){
        mode=source;duration=ctx.getDuration();entries=source==='auto'?schedule(sections,{offset:0,duration}):[];meter=energyMeter();
      }
      const energy=!still&&source!=='off'&&!ctx.isPaused()?ctx.audio.getPower():0;
      const animate=!still&&source!=='off';
      const fx=animate?effects(entries,t,energy):effects([],still?0:t);
      if(animate&&!entries.length)fx.travel+=meter(t,energy);
      const finale=finaleAt(rows.at(-1),t,t,duration);
      fx.finale=still?Number(finale>=.7):finale;
      return fx;
    },dispose(){}};
}
