import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const base=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
const read=file=>fs.readFileSync(path.join(base,file),'utf8');
function union(file,name){
 const body=read(file).match(new RegExp(`(?:export\\s+)?type\\s+${name}\\s*=([^;]+);`))?.[1];
 if(!body||!body.includes('|'))throw Error(`Missing route union ${name}`);
 return [...body.matchAll(/'([^']+)'/g)].map(m=>m[1]);
}
function walk(dir){return fs.readdirSync(path.join(base,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(`${dir}/${e.name}`):[`${dir}/${e.name}`]);}
export function settingsNavigationInventory(){
 const subviews=union('src/stores/useSettingsModalStore.ts','SettingsSubviewId');
 const categories=union('src/components/modal/settings/navigation/androidSettingsCatalog.ts','CatalogCategoryId');
 const rear=union('src/components/modal/settings/rearControlModel.ts','RearSettingsPage');
 const native=[...read('android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsDestination.kt').match(/kinds=setOf\(([^)]+)/)[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
 const roots=['src/components/modal','src/components/audio-tools','src/components/perfCheck','android/app/src/main/java/io/github/huleixin/tingyu/chrome','android/app/src/main/java/io/github/huleixin/tingyu/audio','android/app/src/main/java/io/github/huleixin/tingyu/update'];
 roots.push('android/app/src/main/java/io/github/huleixin/tingyu/minimal');
 const extras=['src/components/shared/OperationPanel.tsx','src/components/shared/ThemedDialog.tsx','src/components/shared/ConfirmDialog.tsx','src/components/shared/MobileSheet.tsx','src/hooks/useNativeBackButton.ts','src/services/modalBackStack.ts','android/app/src/main/java/io/github/huleixin/tingyu/MainActivity.java','android/app/src/main/java/io/github/huleixin/tingyu/SystemBackBridge.kt'];
 const files=[...new Set([...roots.filter(d=>fs.existsSync(path.join(base,d))).flatMap(walk),...extras])].filter(f=>/\.(tsx?|kt|java)$/.test(f));
 const handlers=files.flatMap(file=>read(file).split(/\r?\n/).flatMap((line,index)=>/SettingsBackHandler\(|CommittedBackHandler\(|BackHandler\(|useNativeSettingsDocument\(|registerModalBack\(|onBackStarted\(|onBackProgressed\(|onBackCancelled\(|onBackInvoked\(|legacyKeyUp\(|ModalBottomSheet\(|(?:<|\b)(?:OperationPanel|ConfirmDialog|ThemedDialog|SettingsFullScreenFrame|NativeSettingsContent)\b/.test(line)?[{file,line:index+1,code:line.trim().slice(0,180)}]:[]));
 const sources=files.filter(file=>extras.includes(file)||/settings\/|audio-tools\/Lx|perfCheck|Settings|SupportSheets|ThirdPartyLicenses|CustomTheme|TyPanel|LiquidPopup|LyricsSettings/.test(file));
 return {subviews,categories,rear,native,handlers,sources};
}
export function renderSettingsNavigationAudit(){
 const i=settingsNavigationInventory();
 const rows=(values,mechanism)=>values.map(v=>`| \`${v}\` | ${mechanism(v)} |`).join('\n');
 return `# 1.5.187 设置路由与返回覆盖清单\n\n由当前源码生成：\`node dev/build/auditSettingsNavigation.mjs\`。这是源码覆盖清单，不是真机逐页通过声明。\n\n## 统一提交规则\n\nMainActivity → SystemBackBridge → AndroidX dispatcher。API 33+ 只有系统 onBackInvoked 提交；started/progress/cancelled 不导航。API 24–32 仅未取消按键释放提交。Compose 页面共用 CommittedBackHandler；设置页不在手势预览期间挂载或移出真实页面；确认后保留原有轻量转场。WebView 由确认后的单个 backButton 事件经 modalBackStack / Escape 分派。Material Dialog/Bottom Sheet 由自身窗口的系统提交回调优先消费，LiquidPopup 由原生 Popup 确认返回关闭。顶栏按钮沿用原业务回调。\n\n## 设置首页与分类搜索\n\n- \`settings:index\`：原生设置首页及平板主栏，确认后的共享返回。\n- \`settings:catalog:search\`：原生设置搜索；搜索结果使用同一目标注册表，不另建返回栈。\n\n## 设置分类（${i.categories.length}）\n\n| 路由 | 处理机制 |\n|---|---|\n${rows(i.categories,()=> '原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理')}\n\n## 声明的设置子路由（${i.subviews.length}）\n\n| 路由 | 处理机制 |\n|---|---|\n${rows(i.subviews,v=>v==='accounts'?'原完整 WebView 账号页；系统确认 → modalBackStack/Escape；登录表单/扫码/管理面板优先':v==='lxSources'?'原生设置文档；详情/导入/排序/说明内部 back；结果/更新/删除面板先关闭':['interaction','lab','developer','desktop','mods'].includes(v)?'兼容/平台受限声明；Android 常规分类不暴露此入口，仍由 SettingsModal/Escape 或共享文档处理':'SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费')}\n\n## 纯原生设置目标（${i.native.length}）\n\n| 路由 | 处理机制 |\n|---|---|\n${rows(i.native,()=> 'NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费')}\n\n## 背屏子路由（${i.rear.length}）\n\n| 路由 | 处理机制 |\n|---|---|\n${rows(i.rear,v=>v==='control'||v==='advanced'?'NativeRearControlPage → 共享设置返回':'同一设置文档宿主 → SettingsBackHandler；appearance 子编辑器返回 appearance')}\n\n## 参数化深层页面与弹层\n\n- 舞台编辑器的 common/background/visualizer/subtitle、注册表全部舞台调参、字体/颜色/背景编辑：SettingsModal 同一文档及原生预览岛；不为每个舞台建立不同返回实现。\n- 歌词偏移/过滤、随机样式多选、歌词格式排序、官方接力排序、脚本同页排序、原音乐来源排序：共享表单/排序组件。面板返回取消草稿，已确认配置保留。\n- 第三方音源详情下的说明、更新地址、更新结果、失败记录、检测报告、导入风险确认及删除确认：OperationPanel / ConfirmDialog → TyPanel 的 CommittedBackHandler 或 Material 窗口；不提交父路由。\n- 主题编辑器颜色/AI/导入导出，封面裁剪，USB 设备详情，桌面/蓝牙歌词，权益设备/恢复/兑换，公告与更新，音效/输出/音质/定时等：下表列出当前全部相关宿主/面板调用点；其嵌套内容由同一窗口机制覆盖。\n- 设备性能检测：显式 WebView 测试舞台覆盖层 → modalBackStack；返回取消，恢复临时配置并释放测试资源。\n- 历史显示列表文档兼容分支仍经 NativePageView，不新增页面生产者。背屏显示 Activity 本身只展示控制条，不是设置返回路由，未改其行为。\n\n## 返回、宿主和弹层调用点（${i.handlers.length}）\n\n| 源码位置 | 当前调用 |\n|---|---|\n${i.handlers.map(h=>`| ${h.file}:${h.line} | \`${h.code.replaceAll('`','\u2032').replaceAll('|','&#124;')}\` |`).join('\n')}\n\n## 扫描范围\n\n除注册目标外，逐文件静态扫描了如下设置实现与公共控件，包含隐藏/兼容入口，未执行全量模拟器遍历：\n\n${i.sources.map(f=>`- \`${f}\``).join('\n')}\n`;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 fs.writeFileSync(path.join(base,'docs/SETTINGS-ROUTE-COVERAGE-1.5.187.md'),renderSettingsNavigationAudit());
 const i=settingsNavigationInventory();console.log(JSON.stringify({subviews:i.subviews.length,categories:i.categories.length,rear:i.rear.length,native:i.native.length,handlers:i.handlers.length,sources:i.sources.length}));
}
