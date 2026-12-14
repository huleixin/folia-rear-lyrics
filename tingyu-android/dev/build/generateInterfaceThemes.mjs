import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// dev/build/generateInterfaceThemes.mjs
// One reviewed source owns native colors, WebView recipes and synchronous startup paint.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const spec=JSON.parse(fs.readFileSync(path.join(root,'src/theme/interfaceThemeSpec.json'),'utf8'));
const design=spec.designSystem;
const check=process.argv.includes('--check');
const output=(file,value)=>{
    const target=path.join(root,file);
    if(check){if(!fs.existsSync(target)||fs.readFileSync(target,'utf8')!==value)throw Error('Stale interface theme output: '+file);}
    else{fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,value);}
};
const ids=new Set();
for (const entry of Object.values(spec.native)) {
    if (!spec.roles.includes(entry.role)) throw Error("Unknown native semantic role: " + entry.role);
    for (const mode of ["light", "dark"]) {
        const [hex, alpha] = entry[mode].split("/");
        if (!/^(?:[a-f0-9]{6}|[a-f0-9]{8})$/i.test(hex) ||
            (alpha !== undefined && (!Number.isFinite(Number(alpha)) || Number(alpha) < 0 || Number(alpha) > 1)))
            throw Error("Invalid native token: " + entry[mode]);
    }
}
for (const entry of Object.values(spec.web)) for (const part of entry.recipe)
    if (typeof part !== "string" && !spec.roles.includes(part.role)) throw Error("Unknown Web semantic role: " + part.role);
for(const theme of spec.themes){
    if(!/^[a-z][a-z0-9]*$/.test(theme.id)||ids.has(theme.id))throw Error('Invalid/duplicate theme ID');ids.add(theme.id);
    if(!theme.classic)for(const mode of ['light','dark'])for(const role of spec.roles)
        if(!/^#[0-9a-f]{6}$/i.test(theme[mode]?.[role]||''))throw Error('Missing semantic role: '+theme.id+'/'+mode+'/'+role);
}
if(!spec.themes[0].classic||spec.themes[0].id!=='classic')throw Error('Classic fallback must be first');
for (const [name, colors] of Object.entries(design.functions)) {
    if (!/^[a-z]+$/.test(name) || ['light', 'dark', 'tint'].some(key => !/^#[0-9a-f]{6}$/i.test(colors[key])))
        throw Error('Invalid function color: ' + name);
}
for (const weight of Object.values(design.tintWeights))
    if (!(weight > 0 && weight < 1)) throw Error('Invalid design tint weight');
for (const size of Object.values(design.dimensions))
    if (!Number.isInteger(size) || size <= 0) throw Error('Invalid design dimension');
function nativeValue(value,role,theme,mode){
    const [argb,alpha]=value.split('/');
    const normalized=argb.length===6?'FF'+argb:argb;
    if(!/^[0-9a-f]{8}$/i.test(normalized))throw Error('Invalid native color '+value);
    return {hex:theme.classic?normalized:normalized.slice(0,2)+theme[mode][role].slice(1),alpha:alpha===undefined?undefined:Number(alpha)};
}
function kotlinColor(v){return 'Color(0x'+v.hex+')'+(v.alpha===undefined?'':'.copy(alpha = '+v.alpha+'f)');}
function cssAlpha(value) {
    let alpha=1;
    if(value.startsWith('#')){
        const raw=value.slice(1),hex=raw.length<=4?[...raw].map(c=>c+c).join(''):raw;
        if(hex.length===8)alpha=parseInt(hex.slice(6),16)/255;
    }else{
        const nums=value.match(/[\d.]+%?/g)||[];
        if(nums.length===4)alpha=nums[3].endsWith('%')?parseFloat(nums[3])/100:Number(nums[3]);
    }
    return alpha;
}
function cssColor(value,role,theme,mode){
    if(theme.classic)return value;
    const alpha=cssAlpha(value), hex=theme[mode][role];
    return alpha===1?hex:hex+Math.round(alpha*255).toString(16).padStart(2,'0');
}
const registry=Object.fromEntries(spec.themes.map(theme=>[theme.id,{id:theme.id,label:theme.label,labelKey:theme.labelKey,
    ...Object.fromEntries(['light','dark'].map(mode=>[mode,{
        native:Object.fromEntries(Object.entries(spec.native).map(([key,e])=>[key,nativeValue(e[mode],e.role,theme,mode)])),
        gradients:Object.fromEntries(Object.entries(spec.gradients).map(([key,e])=>[key,theme.classic?e[mode]:[theme[mode].background,theme[mode].backgroundEnd].map(c=>'FF'+c.slice(1))])),
        web:Object.fromEntries(Object.entries(spec.web).map(([key,e])=>['--it-'+key,e.recipe.map(part=>typeof part==='string'?part:cssColor(part.classic,part.role,theme,mode)).join('')]))
    }]))
}]));
output('src/theme/interfaceThemes.generated.ts','// src/theme/interfaceThemes.generated.ts — generated; edit interfaceThemeSpec.json.\nexport const interfaceThemes = '+JSON.stringify(registry,null,2)+' as const;\nexport const interfaceThemeRoles = '+JSON.stringify(spec.roles)+' as const;\nexport type InterfaceThemeId = keyof typeof interfaceThemes | "custom";\nexport function resolveInterfaceTheme(value: unknown): InterfaceThemeId { return value === "custom" ? value : typeof value === "string" && Object.hasOwn(interfaceThemes,value) ? value as keyof typeof interfaceThemes : "classic"; }\n');
const colors=Object.keys(spec.native),gradients=Object.keys(spec.gradients);
let kt='package io.github.huleixin.tingyu.chrome\n\nimport androidx.compose.ui.graphics.Color\n\n// InterfaceThemes.generated.kt — generated from src/theme/interfaceThemeSpec.json.\ninternal object InterfaceThemes {\n';
kt+='    fun resolve(id: String?) = if (id in setOf('+[...spec.themes.map(t=>t.id),'custom'].map(JSON.stringify).join(',')+')) id!! else "classic"\n';
kt+='    fun launchTheme(id: String, mode: String): Int = when((if(id == "custom") "glacier" else resolve(id)) + "_" + mode) {\n';
for(const theme of spec.themes)for(const mode of ["light","dark","system"])
    kt+='        "'+theme.id+'_'+mode+'" -> io.github.huleixin.tingyu.R.style.InterfaceLaunch_'+theme.id+'_'+mode[0].toUpperCase()+mode.slice(1)+'\n';
kt+='        else -> io.github.huleixin.tingyu.R.style.InterfaceLaunch_classic_Dark\n    }\n';
for(const theme of spec.themes)for(const mode of ['light','dark']){
    const data=registry[theme.id][mode],name=theme.id+'_'+mode;
    kt+='    private val '+name+' = listOf('+colors.map(key=>kotlinColor(data.native[key])).join(',')+')\n';
    kt+='    private val '+name+'Gradients = listOf('+gradients.map(key=>'listOf('+data.gradients[key].map(hex=>'Color(0x'+hex+')').join(',')+')').join(',')+')\n';
}
for(const [funName,suffix,type] of [['colors','','List<Color>'],['gradients','Gradients','List<List<Color>>']]){
    kt+='    fun '+funName+'(id: String, light: Boolean): '+type+' = when(resolve(id)) {\n';
    for(const theme of spec.themes)kt+='        '+(theme.id==='classic'?'else':'"'+theme.id+'"')+' -> if(light) '+theme.id+'_light'+suffix+' else '+theme.id+'_dark'+suffix+'\n';
    // Kotlin else must be last.
    kt=kt.replace(/(        else ->[^\n]+\n)((?:        "[^\n]+\n)+)/g,'$2$1');
    kt+='    }\n';
}
kt+='    fun customColors(roles: Map<String, Color>, light: Boolean): List<Color> = if (light) listOf(\n';
const customNative = mode => Object.values(spec.native).map(entry=>{
    const base=nativeValue(entry[mode],entry.role,spec.themes[0],mode);
    return 'roles.getValue("'+entry.role+'").copy(alpha = '+(base.alpha??parseInt(base.hex.slice(0,2),16)/255)+'f)';
}).join(',\n');
kt+=customNative('light')+'\n    ) else listOf(\n'+customNative('dark')+'\n    )\n}\n';
output('android/app/src/main/java/io/github/huleixin/tingyu/chrome/InterfaceThemes.generated.kt',kt);
const upperInitial = name => name[0].toUpperCase()+name.slice(1);
const composeColor = hex => 'Color(0xFF'+hex.slice(1)+')';
const designKt = [
    'package io.github.huleixin.tingyu.chrome', '',
    'import androidx.compose.ui.graphics.Color', '',
    '// Generated from interfaceThemeSpec.json.',
    'internal enum class PageFunctionColor(val lightInk: Color, val darkInk: Color, val tint: Color) {',
    ...Object.entries(design.functions).map(([name, role]) =>
        '    '+name.toUpperCase()+'('+[role.light, role.dark, role.tint].map(composeColor).join(', ')+'),'),
    '}', '',
    'internal object InterfaceDesign {',
    ...Object.entries(design.tintWeights).map(([name, weight]) => '    const val '+upperInitial(name)+' = '+weight+'f'),
    ...Object.entries(design.dimensions).map(([name, size]) => '    const val '+upperInitial(name)+' = '+size),
    '}', '',
].join('\n');
output('android/app/src/main/java/io/github/huleixin/tingyu/chrome/InterfaceDesign.generated.kt',designKt);
const provider='package io.github.huleixin.tingyu.chrome\n\nimport androidx.compose.runtime.Stable\nimport androidx.compose.ui.graphics.Color\nimport androidx.compose.runtime.staticCompositionLocalOf\nimport androidx.compose.ui.graphics.toArgb\n\n// InterfacePalette.kt — generated facade; edit interfaceThemeSpec.json.\n@Stable internal data class InterfacePalette(val light: Boolean = false, val style: String = "classic", private val colorAt: ((Int) -> Color)? = null, private val gradientAt: ((Int) -> List<Color>)? = null) {\n    private val colors = InterfaceThemes.colors(style,light)\n    private val gradients = InterfaceThemes.gradients(style,light)\n'+colors.map((key,i)=>'    val '+key+' get() = colorAt?.invoke('+i+') ?: colors['+i+']\n').join('')+gradients.map((key,i)=>'    val '+key+' get() = gradientAt?.invoke('+i+') ?: gradients['+i+']\n').join('')+'    fun snapshotColors() = colors.indices.map { colorAt?.invoke(it) ?: colors[it] }\n    fun snapshotGradients() = gradients.indices.map { gradientAt?.invoke(it) ?: gradients[it] }\n}\ninternal val LocalInterfacePalette = staticCompositionLocalOf { InterfacePalette() }\ninternal fun ChromeSurface.interfacePaint(palette: InterfacePalette): ChromeSurface =\n    if(id == "stage" || (!palette.light && InterfaceThemes.resolve(palette.style) == "classic" && !light)) this else copy(light=palette.light, ink=if(!palette.light && InterfaceThemes.resolve(palette.style) == "classic") ink else String.format("#%06x",palette.ink.toArgb() and 0xffffff), accent=if(!palette.light && InterfaceThemes.resolve(palette.style) == "classic") accent else String.format("#%06x",palette.accent.toArgb() and 0xffffff))\n';
const paletteHistory = [
    "// android/app/src/main/java/io/github/huleixin/tingyu/chrome/InterfacePalette.kt",
    "// 深色页面背景渐变收编（UI 统一工程）：原先以字面量散落在 NativePageView 等调用点，",
    "// 现在集中到这里，与 InterfacePalette/LightInterfaceColors 对应。数值 = 1.3.182 基线原值。",
    "// The dark branch returns the original literal unchanged, including its alpha.",
    "// Classic retains the historical values above; the registry now owns the former objects.",
].join("\n");
output('android/app/src/main/java/io/github/huleixin/tingyu/chrome/InterfacePalette.kt',
    provider.replace("@Stable",paletteHistory+"\n@Stable")
        .replace('private val gradientAt: ((Int) -> List<Color>)? = null)', 'private val gradientAt: ((Int) -> List<Color>)? = null, private val ordinaryAt: OrdinaryPageColors? = null)')
        .replace('    val ink get()', '    internal val ordinary by lazy { ordinaryAt ?: OrdinaryPageColors(this) }\n    val ink get()'));
const scope=':is(.mobile-library,[data-folia-settings-overlay],[data-folia-search-workspace],[data-folia-keyboard-window],.sleep-scrim,.ty-sheet,.ml-sheet,[data-folia-status-toast],.ty-interface-setting,.ty-search)';
let css='/* src/styles/interfaceThemes.generated.css — generated from interfaceThemeSpec.json. */\n';
const block=(selector,vars)=>selector+' {\n'+Object.entries(vars).map(([k,v])=>'  '+k+': '+v+';').join('\n')+'\n}\n';
css+=block(':root',registry.classic.dark.web);
const kebab = name => name.replace(/[A-Z]/g, part => '-'+part.toLowerCase());
const percent = weight => Number((weight*100).toFixed(2))+'%';
const mix = (color, weight, surface) => 'color-mix(in oklab, '+color+' '+percent(weight)+', '+surface+')';
function ordinaryCss(mode, palette, style) {
    const scale = mode==='light' ? 1 : design.tintWeights.darkScale;
    const p = name => palette[name];
    const variables = {
        '--ty-ui-page':p('background'), '--ty-ui-card':p('surface'), '--ty-ui-sheet':p('sheet'),
        '--ty-ui-field':mode==='light' && style!=='glacier' ? mix(p('ink'), .06, p('surface')) : p('surface'),
        '--ty-ui-ink':p('ink'), '--ty-ui-muted':p('muted'), '--ty-ui-disabled':p('disabled'),
        '--ty-ui-weak':mix(p('muted'), .83, p('background')),
        '--ty-ui-accent':p('accent'), '--ty-ui-on-button':p('onAccent'), '--ty-ui-button':p('button'),
        '--ty-ui-line':mix(p('border'), .14, 'transparent'),
        '--ty-ui-border':mix(p('border'), .22, 'transparent'),
        '--ty-ui-focus':mix(p('accent'), .62, 'transparent'),
        '--ty-ui-pressed':mix(p('ink'), .09, 'transparent'),
        '--ty-ui-selected':mix(p('accent'), design.tintWeights.themeSelection, 'transparent'),
        '--ty-ui-selection-ink':mix(p('ink'), .28, p('accent')),
        '--ty-ui-scrim':mix(p('shadow'), mode==='light' ? .28 : .55, 'transparent'),
        '--ty-ui-info':p('accent'), '--ty-ui-success':p('success'), '--ty-ui-warning':p('warning'),
        '--ty-ui-danger':p('danger'),
    };
    for (const state of ['info', 'success', 'warning', 'danger']) {
        const color = variables['--ty-ui-'+state];
        variables['--ty-ui-'+state+'-surface'] = mix(color, .10, p('surface'));
    }
    for (const [name, role] of Object.entries(design.functions)) {
        variables['--ty-fn-'+name+'-ink'] = role[mode];
        for (const key of ['surface', 'highlight', 'selected', 'pressed']) {
            variables['--ty-fn-'+name+'-'+key] = mix(role.tint, design.tintWeights[key]*scale, p('surface'));
        }
    }
    return variables;
}
function presetOrdinary(theme, mode) {
    const {native,gradients}=registry[theme.id][mode];
    const color = key => '#'+native[key].hex.slice(2);
    return ordinaryCss(mode, {
        background:'#'+gradients.backgrounds[0].slice(2),
        surface:color('surface'), sheet:color('sheet'), ink:color('ink'), muted:color('muted'),
        accent:color('accent'), button:color('button'), onAccent:color('onAccent'), border:color('border'),
        shadow:color('opticalShadow'), disabled:color('disabled'), success:color('statusSuccess'),
        warning:color('statusWarning'), danger:color('panelDanger'),
    },theme.id);
}
css+=block(':root',{
    ...Object.fromEntries(Object.entries(design.dimensions).map(([name,size])=>['--ty-ui-'+kebab(name),size+'px'])),
    ...presetOrdinary(spec.themes[0],'dark'),
});
for (const theme of spec.themes) for (const mode of ['light','dark']) {
    const selector='html[data-interface-theme="'+theme.id+'"][data-interface-appearance="'+mode+'"]';
    const classicFallback=theme.classic ? ',html:not([data-interface-theme])[data-interface-appearance="'+mode+'"]' : '';
    css+=block(selector+classicFallback,presetOrdinary(theme,mode));
}
for (const mode of ['light','dark']) {
    const defaults=spec.themes.find(theme=>theme.id==='glacier')[mode];
    const custom=Object.fromEntries(spec.roles.map(role=>[role,'var(--custom-if-'+role+', '+defaults[role]+')']));
    css+=block('html[data-interface-theme="custom"][data-interface-appearance="'+mode+'"]',ordinaryCss(mode,custom,'custom'));
}
// Rebind aliases at each ordinary boundary so values resolve locally, never through stage tokens.
const source=fs.readFileSync(path.join(root,'src/styles/tingyuTokens.css'),'utf8');
const [darkPart,lightPart]=source.split(/\nhtml\[data-interface-appearance='light'\]/);
const aliases=part=>Object.fromEntries([...part.matchAll(/(--ty-[\w-]+):\s*(var\(--it-[\w-]+\));/g)].map(m=>[m[1],m[2]]));
for(const theme of spec.themes)for(const mode of ['light','dark']){
    const selector='html'+(theme.classic?':not([data-interface-theme]),html[data-interface-theme="classic"]':'[data-interface-theme="'+theme.id+'"]');
    const selectors=selector.split(',').map(s=>s+'[data-interface-appearance="'+mode+'"] '+scope).join(',');
    css+=block(selectors,{...registry[theme.id][mode].web,...aliases(darkPart),...(mode==='light'?aliases(lightPart):{})});
}
// Legacy ordinary boundaries can carry inline CSS aliases. Resolve all of them here,
// while the root and lyric renderer retain their independently owned visual tokens.
for(const theme of spec.themes.filter(t=>!t.classic))for(const mode of ['light','dark']){
    const p=theme[mode],vars={};
    const bind=(names,value)=>names.split(' ').forEach(name=>vars[name]=value+' !important');
    bind('--ui-bg --bg-color --ml-bg --ml-home-base --ty-bg',p.background);
    bind('--ui-surface --ml-surface --ty-card --ty-panel --lx-card',p.surface);
    bind('--ui-sheet --mps-glass --ty-panel-strong',p.sheet);
    bind('--ui-ink --text-primary --ml-ink --ty-text --lx-ink',p.ink);
    bind('--ui-muted --text-secondary --ml-muted --ml-home-muted --ty-muted --ty-settings-muted --lx-muted',p.muted);
    bind('--ui-accent --text-accent --accent-color --ml-jade --ty-accent --ty-settings-mint --lx-accent',p.accent);
    bind('--text-on-accent',p.onAccent);
    bind('--ui-selected --ty-accent-soft',p.accent+'20');
    bind('--ui-line --ml-line --ty-border --ty-settings-line --mps-border --lx-border',p.border+'30');
    for(const [role,value] of Object.entries(p))vars['--if-'+role]=value;
    vars['color-scheme']=mode;
    const selector='html[data-interface-theme="'+theme.id+'"][data-interface-appearance="'+mode+'"]';
    css+=block(selector+' '+scope,vars);
    // Portal menus are part of ordinary controls even when detached from the settings DOM.
    css+=block(selector+' :is([data-folia-themed-dialog],[data-folia-themed-overlay],[data-interface-menu],.ty-lx-manager)',vars);
}
for(const mode of ['light','dark']){
    const vars=Object.fromEntries(Object.entries(spec.web).map(([key,e])=>['--it-'+key,e.recipe.map(part=>{
        if(typeof part==='string')return part;
        const color='var(--if-'+part.role+')', alpha=cssAlpha(part.classic);
        return alpha===1 ? color : 'color-mix(in srgb, '+color+' '+(alpha*100)+'%, transparent)';
    }).join('')]));
    const defaultRoles=spec.themes.find(theme=>theme.id==='glacier')[mode];
    const p=Object.fromEntries(spec.roles.map(role=>[role,'var(--custom-if-'+role+', '+defaultRoles[role]+')']));
    for(const [role,value] of Object.entries(p))vars['--if-'+role]=value;
    for (const [names,role] of [
        ['--ui-bg --bg-color --ml-bg --ml-home-base --ty-bg','background'],
        ['--ui-surface --ml-surface --ty-card --ty-panel --lx-card','surface'],
        ['--ui-sheet --mps-glass --ty-panel-strong','sheet'],
        ['--ui-ink --text-primary --ml-ink --ty-text --lx-ink','ink'],
        ['--ui-muted --text-secondary --ml-muted --ml-home-muted --ty-muted --ty-settings-muted --lx-muted','muted'],
        ['--ui-accent --text-accent --accent-color --ml-jade --ty-accent --ty-settings-mint --lx-accent','accent'],
        ['--text-on-accent','onAccent'],
    ])for(const name of names.split(' '))vars[name]=p[role]+' !important';
    for(const name of ['--ui-selected','--ty-accent-soft'])vars[name]='color-mix(in srgb, '+p.accent+' 12.55%, transparent) !important';
    for(const name of '--ui-line --ml-line --ty-border --ty-settings-line --mps-border --lx-border'.split(' '))vars[name]='color-mix(in srgb, '+p.border+' 18.82%, transparent) !important';
    vars['color-scheme']=mode;
    const selector='html[data-interface-theme="custom"][data-interface-appearance="'+mode+'"]';
    css+=block(selector+' '+scope+','+selector+' :is([data-folia-themed-dialog],[data-folia-themed-overlay],[data-interface-menu],.ty-lx-manager)',{...aliases(darkPart),...(mode==='light'?aliases(lightPart):{}),...vars});
}
// Preview pixels use the original classic bindings; their artwork palettes remain locally owned.
css+=block('[data-folia-stage-preview]',{...registry.classic.dark.web,...aliases(darkPart)});
css+=block('html[data-interface-appearance="light"] [data-folia-stage-preview]',aliases(lightPart));
output('src/styles/interfaceThemes.generated.css',css);
const launch=Object.fromEntries(spec.themes.map(t=>[t.id,Object.fromEntries(['light','dark'].map(m=>[m,'#'+registry[t.id][m].native.launch.hex.slice(2)]))]));
const startup=Object.fromEntries(spec.themes.map(t=>[t.id,Object.fromEntries(['light','dark'].map(m=>{
    const ink='#'+registry[t.id][m].native.launchInk.hex.slice(2);
    const color=role=>'#'+registry[t.id][m].native[role].hex.slice(2);
    return [m,{bg:launch[t.id][m],ink,muted:color('muted'),halo:color('accent'),wave:color('accent'),rgb:[1,3,5].map(i=>parseInt(ink.slice(i,i+2),16)).join(',')}];
}))]));
output('public/interface-theme-startup.css','/* Generated first-frame fallback. */\n:root{--ty-launch-bg:'+startup.classic.dark.bg+';--ty-launch-ink:'+startup.classic.dark.ink+';--ty-launch-rgb:'+startup.classic.dark.rgb+';--ty-launch-muted:'+startup.classic.dark.muted+';--ty-launch-halo:'+startup.classic.dark.halo+';--ty-launch-wave:'+startup.classic.dark.wave+'}\n');
output('public/interface-theme-startup.js','// Generated synchronous startup palette; no fetch, mount or player side effects.\n(function(){var palettes='+JSON.stringify(startup)+',mode="dark",style="classic";try{mode=localStorage.getItem("tingyu_interface_appearance_v1")||mode;style=localStorage.getItem("tingyu_interface_theme_v1")||style;}catch(e){}var native={};try{if(window.TingyuLaunch)native=JSON.parse(window.TingyuLaunch.config());}catch(e){}window.__tingyuLaunch=native;if(native.style)style=native.style;if(native.mode)mode=native.mode;if(style!=="custom"&&!Object.prototype.hasOwnProperty.call(palettes,style))style="classic";var light=typeof native.light==="boolean"?native.light:mode==="light"||(mode==="system"&&typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: light)").matches),root=document.documentElement,m=light?"light":"dark",c=style==="custom"&&native.customTheme&&native.customTheme[m],p=(palettes[style]||palettes.glacier)[m];if(c){p={bg:c.background,ink:c.ink,muted:c.muted,halo:c.accent,wave:c.accent,rgb:[1,3,5].map(function(i){return parseInt(c.ink.slice(i,i+2),16);}).join(",")};Object.keys(c).forEach(function(role){root.style.setProperty("--custom-if-"+role,c[role]);});}root.dataset.launchLight=String(light);root.dataset.launchSkip=String(native.show===false);root.dataset.launchReduced=String(native.reduced===true);root.dataset.interfaceTheme=style;root.style.setProperty("--ty-launch-bg",p.bg);root.style.setProperty("--ty-launch-ink",p.ink);root.style.setProperty("--ty-launch-rgb",p.rgb);["muted","halo","wave"].forEach(function(key){root.style.setProperty("--ty-launch-"+key,p[key]);});})();\n');
// Android 12 starting-window themes are persisted by SplashScreen.setSplashScreenTheme.
for(const night of [false,true]){
    let xml='<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated interface startup resources. -->\n<resources>\n';
    for(const t of spec.themes)for(const m of ["light","dark"])
        xml+='  <color name="interface_launch_'+t.id+'_'+m+'">'+launch[t.id][m]+'</color>\n';
    for(const t of spec.themes)for(const mode of ['Light','Dark','System']){
        const light=mode==='Light'||mode==='System'&&!night,bg=launch[t.id][light?'light':'dark'];
        xml+='  <style name="InterfaceLaunch_'+t.id+'_'+mode+'" parent="AppTheme.NoActionBarLaunch">\n    <item name="android:windowBackground">'+bg+'</item>\n    <item name="windowSplashScreenBackground">'+bg+'</item>\n    <item name="android:windowSplashScreenBackground">'+bg+'</item>\n    <item name="android:windowLightStatusBar">'+light+'</item>\n    <item name="android:windowLightNavigationBar">'+light+'</item>\n  </style>\n';
    }xml+='</resources>\n';output('android/app/src/main/res/values'+(night?'-night':'')+'/interface_themes.generated.xml',xml);
}
console.log(check?'Interface themes are current':'Generated '+ids.size+' interface theme(s)');
