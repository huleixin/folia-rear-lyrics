import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
const {parse}=createRequire(import.meta.url)('@babel/parser');
// Select the original render expression and its transitive top-level bindings.
export async function extractThemeStageRender(file){
 const source=await fs.readFile(file,'utf8'),ast=parse(source,{sourceType:'module',plugins:['typescript','jsx']}),decl=new Map(),imports=[];
 let properties;
 for(const n of ast.program.body){if(n.type==='ImportDeclaration')imports.push(n);if(n.type==='VariableDeclaration')for(const d of n.declarations)decl.set(d.id.name,d);if(n.type==='ExportDefaultDeclaration')properties=n.declaration.arguments?.[0]?.properties;}
 const property=name=>properties?.find(p=>p.key?.name===name)?.value;
 const render=property('render');
 if(!render)throw Error('Missing production render: '+file);
 const names=new Set(),needed=new Set();
 const walk=(n,fn)=>{if(!n||typeof n!=='object')return;fn(n);for(const [k,v]of Object.entries(n))if(!['loc','start','end'].includes(k)){if(Array.isArray(v))v.forEach(x=>walk(x,fn));else if(v&&typeof v==='object')walk(v,fn);}};
 const collect=n=>walk(n,x=>{if(x.type==='Identifier'||x.type==='JSXIdentifier')names.add(x.name)});collect(render);
 let more=true;while(more){more=false;for(const [name,d]of decl)if(names.has(name)&&!needed.has(name)){needed.add(name);collect(d);more=true;}}
 const norm=p=>p.replaceAll('\\','/'),out=["import React from 'react';"];
 for(const n of imports){const xs=n.specifiers.filter(s=>s.local.name!=='React'&&names.has(s.local.name));if(!xs.length)continue;let mod=n.source.value;if(mod.startsWith('.'))mod=norm(path.resolve(path.dirname(file),mod));const defaults=xs.filter(s=>s.type==='ImportDefaultSpecifier').map(s=>s.local.name),named=xs.filter(s=>s.type==='ImportSpecifier').map(s=>source.slice(s.start,s.end));if(named.length)defaults.push('{'+named.join(',')+'}');out.push('import '+defaults.join(',')+' from '+JSON.stringify(mod)+';');}
 for(const [name,d]of decl)if(needed.has(name)){if(d.init?.callee?.property?.name==='lazy'){let mod;walk(d.init,x=>{if(x.type==='CallExpression'&&x.callee.type==='Import')mod=x.arguments[0].value});if(!mod)throw Error('Unsupported lazy component');out.push('import '+name+' from '+JSON.stringify(norm(path.resolve(path.dirname(file),mod)))+';');}else out.push('const '+source.slice(d.start,d.end)+';');}
 out.push('import type {VisualizerSharedProps as ThemeRenderProps} from '+JSON.stringify(norm(path.resolve(path.dirname(file),'../definition')))+';');out.push('const renderStage:(props:ThemeRenderProps)=>React.ReactNode = '+source.slice(render.start,render.end)+';export default renderStage;');
 const metadata=Object.fromEntries(['mode','order','labelKey','labelFallback'].map(key=>[key,property(key)?.value]));
 return{code:out.join('\n'),source,metadata};
}
