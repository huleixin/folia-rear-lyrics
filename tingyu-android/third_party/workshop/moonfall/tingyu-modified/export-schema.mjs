import {SLIDERS, CHOICES, TABS, DEFAULTS, SETTINGS} from 'file:///C:/Users/DELL/tingyu-workshop-phase2/upstream-audit/market/mods/community/moonfall/settings.mjs';
import fs from 'node:fs';
const result={id:'ext:folium.moonfall',upstreamId:'moonfall',renderer:'moonfall-canvas-v1',version:'1.4.0',license:'AGPL-3.0-only',sliders:SLIDERS,choices:CHOICES,tabs:TABS,defaults:DEFAULTS,settings:SETTINGS,assets:[]};
fs.writeFileSync(new URL('./moonfall-schema.json',import.meta.url),JSON.stringify(result,null,2));
console.log(Object.keys(SLIDERS).length,Object.keys(CHOICES).length, SETTINGS.length);
