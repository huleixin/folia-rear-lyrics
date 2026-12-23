import type{RearLyricsStatus}from'../../../services/rearLyricsControl';import type{PageSection}from'../../../types/nativePages';
type T=(key:string,options?:Record<string,unknown>)=>string;
export function themeRearSections(s:RearLyricsStatus|null,busy:boolean,t:T,tapControls=true):PageSection[]{
 const cachedCurrent=!!s?.themeCachedVersion&&(!s.themeLatestVersion||s.themeCachedVersion===s.themeLatestVersion);
 return[
 {id:'theme-compatibility',layout:'message',text:t('rearTheme.compatibility')},
 {id:'theme-standby',layout:'rows',items:[{id:'standby',title:'待机画面',action:'rear:standby'}]},
 {id:'theme-status',title:t('rearControl.status'),layout:'rows',items:[
  {id:'theme-connection',title:t('rearTheme.connection'),subtitle:s?.message||t('rearTheme.waiting')},
  {id:'theme-version',title:t('rearTheme.installed'),subtitle:s?.themeBuildId||t('rearTheme.notConnected')},
  {id:'theme-renderer',title:t('rearTheme.renderer'),subtitle:s?.themeRendererBuildId||t('rearTheme.notConnected')},
  {id:'theme-protocol',title:t('rearTheme.protocol'),subtitle:s?.themeProtocolVersion?String(s.themeProtocolVersion):t('rearTheme.notConnected')},
  {id:'theme-refresh',title:t('rearControl.refresh'),action:'rear:refresh',disabled:busy}]},
 {id:'theme-package',title:t('rearTheme.package'),layout:'rows',items:[
  {id:'theme-download-state',title:t('rearTheme.downloadState'),subtitle:t('rearTheme.state.'+(s?.themeDownloadState||'not-downloaded'))+(s?.themeDownloadState==='downloading'?' '+(s.themeDownloadProgress??0)+'%':'')},
  {id:'theme-latest',title:s?.themeCheckError&&s.themeLatestVersion?t('rearTheme.lastCheckedVersion',{defaultValue:'上次查到的兼容主题'}):t('rearTheme.latest'),subtitle:s?.themeLatestVersion||t('rearTheme.unchecked')},
  {id:'theme-download',title:t(cachedCurrent?'rearTheme.save':'rearTheme.download'),subtitle:s?.themeDownloadError||(cachedCurrent?s.themeCachedVersion+' · '+t('rearTheme.saveHint'):t('rearTheme.downloadHint')),action:cachedCurrent?'rear:theme-export':'rear:theme-download',disabled:busy},
  {id:'theme-update',title:t('rearTheme.checkUpdate'),subtitle:s?.themeCheckError||undefined,action:'rear:theme-check',disabled:busy},
  {id:'theme-changelog',title:t('rearTheme.changelog'),subtitle:s?.themeChangelog||t('rearTheme.unchecked')},
  ...(s?.themeHasPrevious?[{id:'theme-rollback',title:t('rearTheme.rollback'),subtitle:t('rearTheme.rollbackHint'),action:'rear:theme-rollback',disabled:busy}]:[]),
  {id:'theme-guide',title:t('rearTheme.guide'),action:'rear:guide'},
  {id:'theme-diagnostics',title:t('rearTheme.diagnostics'),subtitle:t('rearTheme.diagnosticsHint'),selected:s?.themeDiagnosticsEnabled===true,action:'rear:theme-diagnostics',disabled:busy}]},
 {id:'theme-display',title:t('rearAppearance.title'),layout:'rows',items:[
  {id:'appearance',title:t('rearAppearance.title'),subtitle:t('rearAppearance.entryHint'),action:'rear:appearance'},
  {id:'tap-controls',title:t('rearControl.tapControls'),action:'rear:tap-controls',selected:tapControls},
  {id:'aod',title:t('rearTheme.aod'),subtitle:t('rearTheme.aodExperimental'),action:'rear:theme-aod',selected:s?.themeAod===true,disabled:busy}]},
 ...(s?.themeAod===true?[{id:'theme-aod-display',title:t('rearTheme.aodDisplay'),layout:'rows' as const,items:[
 {id:'aod-simple',title:t('rearTheme.aodSimple'),subtitle:t('rearTheme.aodSimpleHint'),action:'rear:theme-aod-simple',selected:s?.themeAodDisplayMode!=='stage',disabled:busy},
 {id:'aod-stage',title:t('rearTheme.aodStage'),subtitle:t('rearTheme.aodStageHint'),action:'rear:theme-aod-stage',selected:s?.themeAodDisplayMode==='stage',disabled:busy}]}]:[])
];}
