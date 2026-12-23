package io.github.huleixin.tingyu.update

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable internal fun BetaSourcePanel(manifest:UpdateManifest?,colors:UpdateDialogColors,explicitEntry:Boolean=false){
    val context=LocalContext.current.applicationContext
    val store=remember{BetaSourceStore(context)};val scope=rememberCoroutineScope()
    var receipts by remember{mutableStateOf(emptyList<BetaSourceReceipt>())};var pending by remember{mutableStateOf<BetaSourceReceipt?>(null)}
    var busy by remember{mutableStateOf(false)};var status by remember{mutableStateOf("")}
    LaunchedEffect(store){receipts=withContext(Dispatchers.IO){store.list()}}
    val document=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")){uri:Uri?->val r=pending;pending=null;if(uri!=null&&r!=null){scope.launch{busy=true;status=if(store.download(r,uri))"对应源码已保存" else "下载失败或凭证过期，可重试或联系开发者免费获取";busy=false}}}
    val canClaim=manifest?.channel=="private_beta"&&manifest.latestVersionCode==io.github.huleixin.tingyu.BuildConfig.VERSION_CODE.toLong()
    if(!explicitEntry&&receipts.isEmpty()&&!canClaim&&manifest?.channel!="private_beta")return
    Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Text("内测版本对应源码",color=colors.ink,fontSize=15.sp)
        Text("本功能仅供实际收到内测 APK 的用户免费获取对应版本源码。凭证到期、换机或原客户端未保存凭证时，可通过应用内联系开发者，提供版本号与领取记录免费获取。",color=colors.muted,fontSize=12.sp)
        if(explicitEntry||(canClaim&&manifest!=null))Text("获取当前安装版本的源码凭证",color=colors.primaryBtnBg,fontSize=13.sp,modifier=Modifier.fillMaxWidth().heightIn(min=44.dp).clickable(enabled=!busy,role=Role.Button){scope.launch{busy=true;val r=store.claimInstalled();receipts=withContext(Dispatchers.IO){store.list()};status=if(r!=null)"已保存源码凭证" else "暂时无法获取，请刷新内测更新或联系开发者";busy=false}})
        receipts.forEach{r->Text("${if(r.themeSha==null)"版本 ${r.version}" else "背屏主题 · 构建 ${r.version}"} · ${if(r.expiry>System.currentTimeMillis())"保存对应源码 ZIP" else "凭证已过期，请联系开发者"}",color=colors.primaryBtnBg,fontSize=13.sp,modifier=Modifier.fillMaxWidth().heightIn(min=44.dp).clickable(enabled=!busy&&r.expiry>System.currentTimeMillis(),role=Role.Button){pending=r;document.launch(if(r.themeSha==null)"tingyu-${r.version}-corresponding-source.zip" else "tingyu-theme-${r.version}-corresponding-source.zip")})}
        if(busy)Text("处理中…",color=colors.muted,fontSize=12.sp)
        if(status.isNotEmpty())Text(status,color=colors.muted,fontSize=12.sp)
    }
}
