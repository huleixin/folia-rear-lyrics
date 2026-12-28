// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// mods/letterpress/stage.mjs
// 活字 Letterpress：从 Aria 的 LetterpressVisualizer.js + letterpress.css 提取的
// 独立 Folium 歌词样式。原实现 Copyright (c) Aria contributors, AGPL-3.0。
// 这里只保留舞台、纸页、字盘与排版逻辑，外接 Folia 的歌词/时钟。

import { LetterpressVisualizer } from './letterpress-bundle.mjs';

import { stylesheet } from './scoped-styles.mjs';

const toAriaLines = (lines, translationMode = 'translation') => (Array.isArray(lines) ? lines : []).map((line) => {
    const text = String(line.fullText || line.text || '');
    const start = Number.isFinite(line.startTime)
        ? line.startTime * 1000
        : (Number(line.t) || 0) * 1000;
    const end = Number.isFinite(line.endTime)
        ? line.endTime * 1000
        : start + Math.max(0.5, Number(line.dur) || 3) * 1000;
    const words = Array.isArray(line.words)
        ? line.words.map((word) => {
            const ws = Number.isFinite(word.startTime) ? word.startTime : (Number(word.start) || 0);
            const we = Number.isFinite(word.endTime) ? word.endTime : (Number(word.end) || ws);
            return { text: String(word.text || ''), start: ws * 1000, end: we * 1000 };
        }).filter((word) => word.text)
        : [];
    return {
        start,
        end,
        duration: Math.max(1, end - start),
        text,
        original: text,
        translation: String(translationMode === 'romanization' ? line.romanization || '' : line.translation || ''),
        words,
    };
});


class FoliumLetterpress extends LetterpressVisualizer {
    constructor(root, options = {}) {
        super(root, options);
        this._flyCount = 0;
        this._fontsReady = true;
        this._clockMs = 0;
        this._flights = [];
        this._lineGen = 0;
        this.keepPrinted = false;
        this.scatter = false;
        this._colorRanges = typeof options.colorRanges === 'function'
            ? options.colorRanges
            : () => [];
    }

    onLineChange(activeIdx, line) {
        this._lineGen += 1;
        if (!this.keepPrinted) this.recallPrinted(false);
        super.onLineChange(activeIdx, line);
    }

    renderLine(line, slot) {
        super.renderLine(line, slot);
        this.applyKeywordColors(line);
    }

    applyKeywordColors(line) {
        const text = String(line.original || line.text || '');
        if (!text) return;
        const ranges = this._colorRanges(text) || [];
        if (!ranges.length) return;
        let offset = 0;
        for (const el of this.charEls) {
            const value = el.textContent || '';
            const startOffset = offset;
            const endOffset = offset + value.length;
            offset = endOffset;
            const range = ranges.find((item) => item.startOffset < endOffset && item.endOffset > startOffset);
            if (!range || !range.color) continue;
            el.style.setProperty('--lp-keyword-color', range.color);
            el.classList.add('lp-keyword');
        }
    }

    colorOf(item) {
        if (!item || !item.el) return '';
        return item.el.style.getPropertyValue('--lp-keyword-color').trim();
    }

    printChar(item, generation = this._lineGen, age = 0) {
        if (generation !== this._lineGen || this._flyCount >= 120 || this.still) return;
        const target=item.el,cells=this._caseMap?.get(item.firstCh)??[];
        const stageBounds=this.viewContainer.getBoundingClientRect(), safe=this.safe;
        const cell=(safe?cells.find(c=>{const r=c.getBoundingClientRect();return r.left>=stageBounds.left+safe.left&&r.right<=stageBounds.left+safe.left+safe.width&&r.top>=stageBounds.top+safe.top&&r.bottom<=stageBounds.top+safe.top+safe.height;}):null)??cells[0];
        if (!target?.isConnected || !cell?.isConnected) return;
        const paper = target.closest('.lp-paper');
        if (!paper?.classList.contains('is-active')) return;
        const actual=cell.getBoundingClientRect(),bounds=stageBounds;
        const from=safe?{width:actual.width,height:actual.height,left:Math.max(bounds.left+safe.left,Math.min(bounds.left+safe.left+safe.width-actual.width,actual.left)),top:Math.max(bounds.top+safe.top,Math.min(bounds.top+safe.top+safe.height-actual.height,actual.top))}:actual;
        const range = document.createRange();
        range.selectNodeContents(target);
        const measured = range.getBoundingClientRect();
        const to = measured.width >= 1 && measured.height >= 1 ? measured : target.getBoundingClientRect();
        if (from.width < 1 || from.height < 1 || to.width < 1 || to.height < 1) return;
        const label = String(target.textContent || '').trim() || item.firstCh;
        const fly = document.createElement('span');
        fly.className = 'lp-fly';
        fly.textContent = label;
        Object.assign(fly.style, {position:'absolute', zIndex:'5', left: from.left - bounds.left + 'px', top: from.top - bounds.top + 'px', width: from.width + 'px', height: from.height + 'px',
            fontSize: Math.max(8, Math.min(34, from.height * .62 / Math.max(1, Math.sqrt([...label].length)))) + 'px', fontFamily:getComputedStyle(this.viewContainer).fontFamily });
        const keywordColor = this.colorOf(item);
        if (keywordColor) {fly.style.color = keywordColor; fly.style.borderColor = keywordColor;}
        const index = this._charItems?.indexOf(item) ?? 0;
        const paperRect = paper.getBoundingClientRect();
        let centerX = to.left + to.width / 2, centerY = to.top + to.height / 2;
        if (this.scatter && paperRect.width > 40 && paperRect.height > 40) {
            const cols = 5, rows = Math.max(1,Math.ceil(this._charItems.length/cols));
            centerX = paperRect.left + paperRect.width * (.12 + .76 * ((index%cols+.5)/cols));
            centerY = paperRect.top + paperRect.height * (.20 + .60 * ((Math.floor(index/cols)+.5)/rows));
        }
        const dx = centerX - (from.left + from.width/2), dy = centerY - (from.top + from.height/2);
        const scale = Math.max(.25,Math.min(to.width/from.width,to.height/from.height));
        const rot = ((index*37+generation*13)%17)-8;
        const start = this._clockMs - Math.min(340, Math.max(0,age));
        this.viewContainer.appendChild(fly);
        target.classList.add('lp-printing');
        this._flights.push({fly,target,dx,dy,rot,scale,start,returnAt:null});
        this._flyCount++;
    }

    recallPrinted(immediately = true) {
        for (const f of this._flights) {
            f.target?.classList.remove('lp-printing');
            if (immediately) f.fly.remove();
            else f.returnAt ??= this._clockMs;
        }
        if (immediately) { this._flights=[]; this._flyCount=0; }
    }

    paintFlights(timeMs) {
        for (let i=this._flights.length-1;i>=0;i--) {
            const f=this._flights[i];
            const returning=f.returnAt!=null;
            const a = returning ? Math.min(1,Math.max(0,(timeMs-f.returnAt)/280)) : Math.min(1,Math.max(0,(timeMs-f.start)/340));
            if (returning && a>=1) {f.fly.remove();this._flights.splice(i,1);continue;}
            const progress = returning ? 1-a*a*(3-2*a) : 1-(1-a)**3;
            f.fly.style.transform=`translate(${f.dx*progress}px,${f.dy*progress}px) rotate(${f.rot*progress}deg) scale(${1+(f.scale-1)*progress})`;
            f.fly.style.opacity=returning?String(1-a*.8):'1';
            f.fly.classList.toggle('lp-fly-landed',!returning && a===1);
        }
        this._flyCount=this._flights.length;
    }


    onUpdate(timeMs) {
        this._clockMs = timeMs;
        const items = this._charItems || [];
        const generation = this._lineGen;
        const before = items.map(item=>item.state);
        super.onUpdate(timeMs);
        for(let i=0;i<items.length;i++) {
            const item=items[i];
            if(before[i]<1 && item.state>=1 && !item.isSpace && item.firstCh)
                this.printChar(item,generation,timeMs-item.s);
        }
        this.paintFlights(timeMs);
    }

    destroy(){ this.recallPrinted(true);super.destroy(); }

}

export const mountLetterpress = (container, ctx, folium) => {
    const root = document.createElement('div');
    root.className = 'lp-mod-root'; root.dataset.workshopLetterpress='true';
    container.append(root);
    const style=document.createElement('style');style.textContent=stylesheet;root.append(style);
    const colorRanges = text => folium.lyrics.buildWordColorRanges?.(text,ctx.getTheme().wordColors||[])??[];
    const viz = new FoliumLetterpress(root,{ colorRanges });
    viz.init();
    let lyricKey='', previousMode='', previousScale=0, previousTime=-Infinity;
    let display=ctx.getDisplay(), disposed=false;
    function refresh(){
      if(disposed)return;
      const settings=ctx.getSettings(), surface=ctx.getSurface(), theme=ctx.getTheme();
      display=ctx.getDisplay();
      const fontStack=folium.theme.resolveFontStack(theme);
      root.style.fontFamily=fontStack;
      root.style.setProperty('--vis-font-family',fontStack);
      root.style.setProperty('--app-font-family',fontStack);
      root.classList.toggle('lp-host-transparent',surface.transparent===true);
      root.classList.toggle('lp-host-hide-text',display.showText===false);
      const w=root.clientWidth||1,h=root.clientHeight||1, safe=surface.safeArea??{left:0,top:0,width:w,height:h};
      const x=Math.max(0,safe.left),y=Math.max(0,safe.top),sw=Math.max(1,Math.min(w-x,safe.width)),sh=Math.max(1,Math.min(h-y,safe.height));
      root.style.setProperty('--lp-safe-x',`${x}px`);root.style.setProperty('--lp-safe-y',`${y}px`);
      root.style.setProperty('--lp-safe-w',`${sw}px`);root.style.setProperty('--lp-safe-h',`${sh}px`);
      root.style.setProperty('--lp-size-base',`${Math.max(12,Math.min(92,sh*.16,(surface.target==='rear'?Math.max(24,sw*.065):Math.max(26,sw*.046))))}px`);
      viz.safe=surface.target==='rear'?{left:x,top:y,width:sw,height:sh}:null;
      const mode=display.subtitleContentMode==='romanization'?'romanization':'translation';
      const key=String(ctx.lyricDocumentKey??JSON.stringify(ctx.lines));
      if(key!==lyricKey||mode!==previousMode){lyricKey=key;previousMode=mode;viz.recallPrinted(true);viz.setLyrics(toAriaLines(ctx.lines,mode),{});}
      const scale=(Number(settings.fontScale)||1)*(Number(display.lyricsFontScale)||1);
      const showTranslation=settings.showTranslation!==false&&display.showSubtitleTranslation!==false;
      if(viz.keepPrinted&&!settings.accumulate)viz.recallPrinted(true);
      if(viz.scatter!==!!settings.scatter)viz.recallPrinted(true);
      viz.still=!!ctx.staticMode;viz.keepPrinted=!!settings.accumulate;viz.scatter=!!settings.scatter;
      viz.onApplySettings({fontSize:scale,showTranslation});
      root.style.setProperty('--lp-font-scale',String(scale));
      for(const slot of viz.slots??[]){slot._trans.style.display=showTranslation&&slot._trans.textContent?'':'none';}
      if(previousScale!==scale){previousScale=scale;viz.handleResize();}
      if(viz.still||display.showText===false)viz.recallPrinted(true);
      if(!ctx.lines.length)root.classList.add('lp-host-hide-text');
    }
    const play=()=>{
      if(disposed||display.showText===false||!ctx.lines.length)return;
      const time=ctx.lyricTime.get();
      // The host remounts on seeks. Also clear local glyphs on a backwards or large jump.
      if(time<previousTime-.05||time-previousTime>1.0){viz.recallPrinted(true);}
      previousTime=time;viz._clockMs=time*1000;
      if(ctx.staticMode){
         const i=Math.max(0,Math.min(viz.lines.length-1,ctx.staticLineIndex??0));
         const l=viz.lines[i];if(l){viz.update(Math.max(l.start,l.end-1)/1000);for(const s of viz.charEls){s.classList.add('lp-sung');s.classList.remove('lp-active');}}}
      else viz.update(time);
    };
    refresh();ctx.onResize(()=>{viz.recallPrinted(true);refresh();viz.handleResize();play();});
    ctx.onChange(()=>{refresh();play();});ctx.onFrame(play);play();
    return ()=>{disposed=true;viz.destroy();root.remove();};
};
