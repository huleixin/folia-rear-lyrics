export const themeRearZh={
  "miroUnavailable": "当前主题包暂未确认支持米偌，请更新背屏主题包并重新应用后刷新连接状态。",
  "tuneUnavailable": "\u5f53\u524d\u80cc\u5c4f\u6e32\u67d3\u5668\u5c1a\u672a\u786e\u8ba4\u652f\u6301\u8c03\u8c10\u3002\u8bf7\u5c06\u5df2\u517c\u5bb9\u7684\u4e3b\u9898\u5e94\u7528\u540e\u5237\u65b0\u8fde\u63a5\u72b6\u6001\u3002",
  "mode": "主题模式",
  "waiting": "等待主题读取",
  "compatibility": "适用于支持 MAML WebView 背屏的小米机型。需要手动替换主题包，系统版本差异可能影响显示。网页背景和投稿模组不随主题导出，将使用内置回退。",
  "connection": "主题连接与显示",
  "installed": "实际主题构建",
  "renderer": "实际渲染器",
  "protocol": "通信协议",
  "notConnected": "尚未收到主题回执",
  "package": "背屏主题包",
  "export": "导出背屏主题包",
  "exportHint": "导出已下载并校验的主题包，可选择下载目录",
  "guide": "主题安装与恢复教程",
  "checkUpdate": "检查主题包更新",
  "aod": "息屏歌词（实验性）",
  "aodExperimental": "AOD 通知与显示依机型而异；默认关闭，不强制唤醒背屏。",
  "guideBackup": "1. 在系统主题中备份当前背屏主题，保留可恢复文件。",
  "guideExport": "2. 下载并导出听屿主题 ZIP，使用系统文件选择器保存到下载目录。",
  "guideReplace": "3. 在系统背屏设置中生成并应用一份 AI 动态壁纸。用本机已支持的文件管理方式进入 Android/data/com.android.thememanager/files/MIUI/.ai_wallpaper/maml/，按时间找到刚生成目录的 rearscreen。先备份该文件，再将导出的 ZIP 改名为 rearscreen（去掉 .zip）手动覆盖原文件，重新应用或退出重进背屏设置。若系统拒绝访问目录，请停止，恢复备份；听屿不会代写其他应用私有目录。",
  "guideVerify": "4. 选择主题模式并开启背屏歌词。播放后检查实际主题构建及兼容性，之后可在听屿内调整舞台和外观，无需重复安装。",
  "guideRestore": "5. 关闭主题模式后可恢复原系统主题。更新主题包前保留备份，版本不兼容时检查更新，下载并替换主题包。"
};
export const themeRearEn={
  "mode": "Theme mode",
  "waiting": "Waiting for theme",
  "compatibility": "For Xiaomi rear displays with MAML WebView. Manual theme replacement is required; system versions may differ. Webpage backgrounds and submitted mods use built-in fallbacks.",
  "connection": "Theme connection and display",
  "installed": "Running theme build",
  "renderer": "Running renderer",
  "protocol": "Protocol",
  "notConnected": "No theme receipt yet",
  "package": "Rear theme package",
  "export": "Export rear theme ZIP",
  "exportHint": "Save offline with the system file picker, including Downloads",
  "guide": "Installation and recovery guide",
  "checkUpdate": "Check theme compatibility",
  "aod": "AOD lyrics (experimental)",
  "aodExperimental": "Device-dependent. Off by default; never forces the panel awake.",
  "guideBackup": "1. Back up your current system rear theme and its recovery files.",
  "guideExport": "2. Export the bundled ZIP to Downloads with the system file picker.",
  "guideReplace": "3. Generate and apply an AI rear wallpaper. Using a file manager supported by your ROM, locate Android/data/com.android.thememanager/files/MIUI/.ai_wallpaper/maml/<new folder>/rearscreen. Back up rearscreen, rename the exported ZIP to rearscreen (without .zip), replace manually and reapply the wallpaper. Stop if your ROM denies access; Tingyu never writes to another app’s private folders.",
  "guideVerify": "4. Select Theme mode and enable rear lyrics. Check the running build. Change stages and appearance in Tingyu without reinstalling the theme.",
  "guideRestore": "5. Disable Theme mode and restore your original theme if needed. Keep backups; export and replace the bundled package when incompatible."
};
export const themeRearIn={
  "mode": "Mode tema",
  "waiting": "Menunggu tema",
  "compatibility": "For Xiaomi rear displays with MAML WebView. Manual theme replacement is required; system versions may differ. Webpage backgrounds and submitted mods use built-in fallbacks.",
  "connection": "Koneksi dan tampilan tema",
  "installed": "Build tema aktif",
  "renderer": "Perender aktif",
  "protocol": "Protokol",
  "notConnected": "Belum ada respons tema",
  "package": "Paket tema layar belakang",
  "export": "Ekspor ZIP tema layar belakang",
  "exportHint": "Save offline with the system file picker, including Downloads",
  "guide": "Panduan pemasangan dan pemulihan",
  "checkUpdate": "Check theme compatibility",
  "aod": "Lirik AOD (eksperimental)",
  "aodExperimental": "Device-dependent. Off by default; never forces the panel awake.",
  "guideBackup": "1. Back up your current system rear theme and its recovery files.",
  "guideExport": "2. Export the bundled ZIP to Downloads with the system file picker.",
  "guideReplace": "3. Generate and apply an AI rear wallpaper. Using a file manager supported by your ROM, locate Android/data/com.android.thememanager/files/MIUI/.ai_wallpaper/maml/<new folder>/rearscreen. Back up rearscreen, rename the exported ZIP to rearscreen (without .zip), replace manually and reapply the wallpaper. Stop if your ROM denies access; Tingyu never writes to another app’s private folders.",
  "guideVerify": "4. Select Theme mode and enable rear lyrics. Check the running build. Change stages and appearance in Tingyu without reinstalling the theme.",
  "guideRestore": "5. Disable Theme mode and restore your original theme if needed. Keep backups; export and replace the bundled package when incompatible."
};

Object.assign(themeRearZh,{downloadState:'下载与安装状态',latest:'最新兼容主题',unchecked:'尚未检查',download:'下载背屏主题包',downloadHint:'从内测主题清单获取，下载后校验完整性；仍需手动替换安装',changelog:'主题更新日志',rollback:'导出上一个已下载版本',diagnostics:'主题专项诊断',diagnosticsHint:'按需启用原生动画探针及诊断；不代表物理显示已验证',state:{'not-downloaded':'未下载',downloading:'正在下载','downloaded-awaiting-install':'已下载，等待替换安装','installed-latest':'新版主题已连接生效','update-available':'存在可用更新',incompatible:'主题版本不兼容','download-failed':'下载失败，可重试'}});
Object.assign(themeRearEn,{downloadState:'Download and installation',latest:'Latest compatible theme',unchecked:'Not checked',download:'Download rear theme',downloadHint:'Download and verify from the beta theme feed; manual replacement is required',changelog:'Theme changelog',rollback:'Export previous downloaded version',diagnostics:'Theme diagnostics',diagnosticsHint:'Enable native animation probe and diagnostics when needed; physical rendering remains unverified',state:{'not-downloaded':'Not downloaded',downloading:'Downloading','downloaded-awaiting-install':'Downloaded, waiting for installation','installed-latest':'Latest theme connected','update-available':'Update available',incompatible:'Incompatible theme','download-failed':'Download failed; retry'}});
Object.assign(themeRearZh,{download:'下载并保存背屏主题包',downloadHint:'先选择保存位置，再下载并校验；完成后按教程手动替换安装',save:'保存背屏主题包',saveHint:'选择保存位置，复用已校验缓存，无需重复下载',rollback:'保存上一版主题（回退）',rollbackHint:'恢复到上次更新前的旧主题，不是当前下载的版本'});
Object.assign(themeRearEn,{download:'Download and save rear theme',downloadHint:'Choose a save location, then download and verify; replace the system theme manually',save:'Save rear theme ZIP',saveHint:'Choose a location to save the verified cache without downloading again',rollback:'Save previous theme (rollback)',rollbackHint:'Restore the version before the last update, rather than the current theme'});
Object.assign(themeRearIn,{download:'Unduh dan simpan tema',downloadHint:'Pilih lokasi penyimpanan, lalu unduh dan verifikasi; pasang tema secara manual',save:'Simpan ZIP tema',saveHint:'Simpan cache terverifikasi tanpa mengunduh lagi',rollback:'Simpan tema sebelumnya (pemulihan)',rollbackHint:'Pulihkan tema sebelum pembaruan terakhir, bukan tema saat ini'});

Object.assign(themeRearZh,{aodDisplay:'息屏歌词显示方式',aodSimple:'精简歌词',aodSimpleHint:'MAML 原生低功耗歌词，保留为兼容回退',aodStage:'跟随歌词舞台',aodStageHint:'跟随当前全部舞台；真实 AOD 兼容性待真机验证，渲染失败回退精简歌词'});
for(const copy of [themeRearEn,themeRearIn])Object.assign(copy,{aodDisplay:'AOD display',aodSimple:'Simple lyrics',aodSimpleHint:'Native low-power MAML lyrics and compatibility fallback',aodStage:'Follow lyric stage',aodStageHint:'Follows every current stage. Real AOD compatibility awaits device verification; failures use simple lyrics.'});
