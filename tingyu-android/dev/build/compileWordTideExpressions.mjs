// Development-only code generation from audited bundled AGPL source. Never runs on an installed device.
// SPDX-License-Identifier: AGPL-3.0-or-later
import {parse,parseExpressionAt} from 'acorn';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const sourceDir=path.join(root,'third_party/workshop/word-tide-v2');
const output=path.join(root,'src/components/visualizer/workshop/secondBatch/wordTideV2/expressions.mjs');
const files=['skin.mjs','decorData.mjs','stageArt.mjs','stage.mjs','slots.mjs','cards.mjs'];
const strings=new Set();
const walk=(n,fn,parent,key)=>{if(!n||typeof n!=='object')return;if(n.type)fn(n,parent,key);for(const [k,v] of Object.entries(n)){if(k==='start'||k==='end')continue;if(Array.isArray(v))v.forEach(x=>walk(x,fn,n,k));else if(v?.type)walk(v,fn,n,k);}};
for(const file of files){const tree=parse(fs.readFileSync(path.join(sourceDir,file),'utf8'),{ecmaVersion:'latest',sourceType:'module'});walk(tree,n=>{if(n.type==='Literal'&&typeof n.value==='string'&&n.value.startsWith('=')) strings.add(n.value);});}
const safeTypes=new Set('ArrayExpression BinaryExpression CallExpression ConditionalExpression Identifier Literal LogicalExpression MemberExpression ObjectExpression Property UnaryExpression'.split(' '));
const safeNames=new Set('__follow __followShared __followV abs clamp clock cos count easeIn easeInOut easeOut floor glyph host index isNull item let lightness lyricProgress lyrics max measureText min mix motion params pi playback pow prefs props random range saturate sin slice smoothstep springTo state textHeight theme time track viewport withLightness'.split(' '));
const blockedProperties=new Set(['constructor','prototype','__proto__','eval','Function','caller','callee','arguments']);
const lines=[];
for(const source of strings){
    if(source==='=')continue;
    const sites=[];const body=source.slice(1).replace(/#[0-9A-Fa-f]{6}\b/g,v=>JSON.stringify(v)).replace(/(?<![\w.$])followVelocity\(/g,()=>{sites.push('v');return `__followV(${sites.length-1}, `;}).replace(/(?<![\w.$])followShared\(/g,'__followShared(').replace(/(?<![\w.$])follow\(/g,()=>{sites.push('f');return `__follow(${sites.length-1}, `;});
    const tree=parseExpressionAt(body,0,{ecmaVersion:'latest',sourceType:'script'});if(body.slice(tree.end).trim())throw new Error('Unexpected trailing input');
    const edits=[];walk(tree,(n,p,k)=>{
        if(!safeTypes.has(n.type))throw new Error(`Unreviewed AST node ${n.type}`);
        if(n.type==='MemberExpression'&&n.property.type==='Literal'&&blockedProperties.has(n.property.value))throw new Error('Unexpected property');
        if(n.type!=='Identifier')return;
        if((p?.type==='MemberExpression'&&!p.computed&&k==='property')||(p?.type==='Property'&&!p.computed&&k==='key'&&!p.shorthand)){if(blockedProperties.has(n.name))throw new Error('Unexpected property');return;}
        if(p?.type==='Property'&&p.shorthand||!safeNames.has(n.name))throw new Error(`Unreviewed scope identifier ${n.name}`);
        edits.push([n.start,n.end,`s[${JSON.stringify(n.name)}]`]);
    });
    let code=body;edits.sort((a,b)=>b[0]-a[0]);for(const [start,end,replacement] of edits) code=code.slice(0,start)+replacement+code.slice(end);
    lines.push(`  [${JSON.stringify(source)},[s=>(${code}),${JSON.stringify(sites)}]],`);
}
if(strings.size!==355||lines.length!==354)throw new Error(`Reviewed expression count changed: ${strings.size}/${lines.length}`);
const generated='// Generated static, audited expressions. SPDX-License-Identifier: AGPL-3.0-or-later\nexport const expressions = new Map([\n'+lines.join('\n')+'\n]);\n';
if(process.argv.includes('--check')){if(fs.readFileSync(output,'utf8').replace(/\r\n/g,'\n')!==generated)throw new Error('Word Tide expressions need regeneration');}else fs.writeFileSync(output,generated);
console.log(`${lines.length} fixed expressions verified`);
