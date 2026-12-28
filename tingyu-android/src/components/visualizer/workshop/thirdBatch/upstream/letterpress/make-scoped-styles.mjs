import postcss from 'postcss';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
const dir=dirname(fileURLToPath(import.meta.url));
const css=postcss.parse(await readFile(join(dir,'upstream-styles.css'),'utf8'));
const root='[data-workshop-letterpress]';
css.walkRules(rule=>{
 if(rule.parent?.type==='atrule'&&rule.parent.name.includes('keyframes'))return;
 const selectors=rule.selectors.filter(s=>!/(?:\.player-container|\.preview-player|#lyricStyleControls|#ariaRoot|\.vm-lp)/.test(s)&&/\.lp-|\.visualizer-stage-letterpress/.test(s));
 if(!selectors.length){rule.remove();return;}
 const layout=selectors.some(s=>/\.lp-layout-/.test(s));
 rule.selectors=selectors.map(s=>s.startsWith('.lp-mod-root')?s.replace(/^\.lp-mod-root/,root):root+' '+s);
 if(layout)rule.walkDecls(d=>{
  if(!['left','top','width','height'].includes(d.prop)||!/^\d+(?:\.\d+)?%$/.test(d.value))return;
  const frac=parseFloat(d.value)/100;const axis=['left','width'].includes(d.prop)?'w':'h';
  const offset=d.prop==='left'?'var(--lp-safe-x,0px) + ':d.prop==='top'?'var(--lp-safe-y,0px) + ':'';
  d.value=`calc(${offset}var(--lp-safe-${axis},100%) * ${frac})`;
 });
});
let result=css.toString();
result+=`\n${root} .visualizer-stage-letterpress { --lp-main-size:calc(var(--lp-size-base,32px) * var(--lp-font-scale,1));font-family:var(--vis-font-family,sans-serif)!important; }\n${root}.lp-host-transparent, ${root}.lp-host-transparent .visualizer-stage-letterpress {background:transparent;}\n${root}.lp-host-transparent .lp-case {opacity:.42;}\n${root}.lp-host-hide-text .lp-paper, ${root}.lp-host-hide-text .lp-fly {visibility:hidden !important;}\n${root}.lp-host-hide-text .lp-sort {color:transparent!important;text-shadow:none!important;}\n${root} .lp-fly {position:absolute;z-index:5;}\n${root} .lp-mea {visibility:hidden!important;pointer-events:none!important;}\n${root} .lp-folio, ${root} .lp-colorbar {max-width:70%;overflow:hidden;}\n${root} .lp-paper {padding: min(4%,12px) min(5%,14px);}\n${root} .lp-paper, ${root} .lp-giant, ${root} .lp-trans { overflow-wrap:anywhere; }\n${root} .lp-char {white-space:pre-wrap;}\n`;
await writeFile(join(dir,'scoped-styles.mjs'),'// Scoped derivative of upstream-styles.css; regenerate with make-scoped-styles.mjs.\nexport const stylesheet='+JSON.stringify(result)+';\n');
