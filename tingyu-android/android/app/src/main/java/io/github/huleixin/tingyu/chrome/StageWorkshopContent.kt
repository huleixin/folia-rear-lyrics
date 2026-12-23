package io.github.huleixin.tingyu.chrome

import android.text.format.Formatter
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import io.github.huleixin.tingyu.update.BetaSourcePanel
import io.github.huleixin.tingyu.update.rememberUpdateDialogColors
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.security.MessageDigest
import io.github.huleixin.tingyu.workshop.validateWorkshopPreviewWebP
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject

private fun JSONArray?.workshopObjects(): List<JSONObject> =
    if (this == null) emptyList() else List(length(), ::optJSONObject).filterNotNull()
private fun JSONObject.workshopManifest() = optJSONObject("manifest") ?: this
private fun JSONObject.workshopId() = workshopManifest().optString("id")
private fun JSONObject.workshopName() = workshopManifest().optString("name").ifBlank { workshopId() }
private fun JSONObject.workshopTargets(): Set<String> {
    val array = workshopManifest().optJSONArray("targets") ?: return emptySet()
    return List(array.length()) { array.optString(it) }.toSet()
}

/** Compose UI is the existing stage settings route's only owner. Catalogue data never runs code. */
@Composable
internal fun StageWorkshopContent(
    theme: TyPanelTheme,
    screen: String,
    allowSelection: Boolean,
    snapshot: JSONObject,
    tab: String,
    onTab: (String) -> Unit,
    detailId: String?,
    onDetail: (String?) -> Unit,
    command: (String, String, String?, Any?) -> Unit,
    onEntitlements: () -> Unit,
    builtInResources: @Composable () -> Unit,
) {
    val context = LocalContext.current
    var confirmDelete by remember(screen) { mutableStateOf<String?>(null) }
    val directory = snapshot.optJSONArray("catalogEntries").workshopObjects()
    val installed = snapshot.optJSONArray("installed").workshopObjects()
    val tasks = (snapshot.optJSONArray("jobs") ?: snapshot.optJSONArray("tasks")).workshopObjects()
    val catalogReady = snapshot.optBoolean("configured", false)
    val activeId = (snapshot.optJSONObject("selections") ?: snapshot.optJSONObject("selection"))?.optString(screen).orEmpty()
    val activeVersion = snapshot.optJSONObject("selectionVersions")?.optInt(screen,0) ?: 0
    val entitled = snapshot.optBoolean("entitled")
    val error = if (snapshot.isNull("errorCode")) "" else snapshot.optString("errorCode")
    val busy = tasks.any { it.optString("id") == "@catalog" && it.optString("phase") == "checking" }
    val fresh = snapshot.optBoolean("catalogFresh")
    val rearCapability=snapshot.optJSONObject("rearCapability")
    val networkStatus=snapshot.optString("catalogNetworkStatus","unknown")
    val networkMessage=when(networkStatus){
        "network_error"->"暂时无法连接目录；已下载且仍获准使用的舞台不受影响。"
        "auth_error"->"目录访问验证失败，请刷新重试。"
        "service_error"->"目录服务暂时不可用，请稍后重试。"
        "integrity_error"->"新目录校验失败，已保留此前可信内容。"
        else->""
    }
    val permissionError = networkStatus=="auth_error" || error in setOf("permission","entitlement","pro_required","not_entitled","catalog_unauthorized","catalog_forbidden","catalog_http_401","catalog_http_403")
    fun record(id:String):WorkshopUiRecord=WorkshopUiRecord(id,installed.firstOrNull{it.workshopId()==id},directory.firstOrNull{it.workshopId()==id},tasks.firstOrNull{it.optString("id")==id},screen,activeId,activeVersion,allowSelection,rearCapability,networkStatus)
    fun cardStatus(item:JSONObject)=record(item.workshopId()).cardStatus()
    val row = detailId?.let { id -> installed.firstOrNull { it.workshopId() == id }
        ?: directory.firstOrNull { it.workshopId() == id } }
    fun size(bytes: Long) = Formatter.formatFileSize(context, bytes.coerceAtLeast(0L))
    fun run(op: String, id: String = "", key: String? = null, value: Any? = null) = command(op, id, key, value)

    if (row != null) {
        val id=row.workshopId()
        val state=record(id)
        val manifest=row.workshopManifest()
        val local=state.exactLocal
        val listing=state.listing
        val pending=state.task
        val premium=manifest.optString("access")=="pro"
        val quality=manifest.optJSONArray("quality")?.let{a->List(a.length()){a.optString(it)}}.orEmpty()
        val primary=state.primary()
        val clipboard=LocalClipboardManager.current
        var openSource by remember(id){mutableStateOf(false)}
        var openTech by remember(id){mutableStateOf(false)}
        var showLicense by remember(id){mutableStateOf(false)}
        var sourceError by remember(id){mutableStateOf("")}
        val sourceUrl=manifest.optString("sourceUrl")
        val sourceCommit=manifest.optString("sourceCommit")
        val cleanNotes=manifest.optString("changelog").replace("Bundled reviewed renderer; signed declarative resource and corresponding-source offer.","").trim()
        val preview=row.optJSONObject("preview") ?: listing?.takeIf{it.workshopManifest().optInt("versionCode")==manifest.optInt("versionCode")}?.optJSONObject("preview")
        fun openOriginal(){
            val parsed=runCatching{java.net.URI(sourceUrl)}.getOrNull()
            if(parsed==null||parsed.scheme!="https"||parsed.host.isNullOrBlank()||parsed.userInfo!=null){sourceError="来源地址暂不可用";return}
            if(runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(sourceUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}.isFailure){
                clipboard.setText(AnnotatedString(sourceUrl));sourceError="无法打开浏览器，已复制原始项目地址。"
            }
        }
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            WorkshopPreviewImage(preview,theme,row.workshopName())
            Text(row.workshopName(),color=theme.text,fontSize=24.sp,fontWeight=FontWeight.SemiBold)
            if(manifest.optString("description").isNotBlank())Text(manifest.optString("description"),color=theme.muted,fontSize=14.sp,lineHeight=20.sp,maxLines=2,overflow=TextOverflow.Ellipsis)
            Text("作者 · "+manifest.optString("author"),color=theme.accent,fontSize=13.sp,modifier=Modifier.heightIn(min=44.dp).chromeClickable(role=Role.Button,corner=8.dp,onClick={openOriginal()}).wrapContentHeight(Alignment.CenterVertically),maxLines=1,overflow=TextOverflow.Ellipsis)
            Text("版本 "+manifest.optString("versionName")+" · "+size(row.optLong("size"))+(if(premium)" · 听屿 Pro" else " · 免费"),color=theme.muted,fontSize=12.sp)
            Text(state.cardStatus(),color=theme.text,fontSize=13.sp,fontWeight=FontWeight.Medium)
            if(state.updateAvailable)Text("已安装 "+manifest.optString("versionName")+" · 新版 "+(state.entryManifest?.optString("versionName")?:"")+" · "+size(listing?.optLong("size")?:0),color=theme.muted,fontSize=12.sp)
            if(state.processing){
                val progress=state.progress
                if(progress!=null&&state.phase=="downloading")LinearProgressIndicator(progress={progress/100f},modifier=Modifier.fillMaxWidth())
                else LinearProgressIndicator(modifier=Modifier.fillMaxWidth())
            }
            if(state.phase=="failed")Text(workshopError(pending?.optString("errorCode").orEmpty()),color=theme.danger,fontSize=12.sp)
            Button(onClick={if(primary.operation=="entitlements")onEntitlements() else run(primary.operation,id)},enabled=primary.enabled,
                modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),shape=RoundedCornerShape(14.dp),
                colors=ButtonDefaults.buttonColors(containerColor=theme.accent,contentColor=LocalInterfacePalette.current.onAccent)){
                Text(primary.label,fontSize=14.sp,fontWeight=FontWeight.Medium)
            }
            if(state.installed&&state.use.canUse&&!allowSelection&&!state.selected)Text("请进入当前屏幕的手动舞台样式后选择。",color=theme.muted,fontSize=12.sp)
            if(state.updateAvailable&&!state.download.canDownload)Text("已下载版本可按当前权限继续使用，更新："+WorkshopUiRecord.reasonLabel(state.download.downloadReason,screen,rearCapability),color=theme.muted,fontSize=12.sp)
        }
        SettingsGroup(theme,"兼容性") {
            WorkshopInfoRow(theme,"正屏",state.compatibility("front"))
            WorkshopInfoRow(theme,"背屏",state.compatibility("rear"))
            if(state.compatibility("rear")=="支持"&&rearCapability?.optString("mode")=="shizuku")
                Text("Shizuku 使用应用自有背屏渲染；其他模式以当前实际兼容状态为准。",color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(horizontal=12.dp,vertical=5.dp))
            if(state.fixedRearRenderer)
                Text("LSP 背屏使用舞台固定默认效果，暂不支持工坊参数调节。正屏参数不受影响。",color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(horizontal=12.dp,vertical=5.dp))
            WorkshopInfoRow(theme,"画质",if("low" in quality)"支持省电档" else "未声明省电档")
        }
        if(local!=null&&state.use.canUse&&state.parametersAvailable) {
            val schema = manifest.optJSONArray("settings").workshopObjects()
            val parameterEnabled = state.selected
            val values = snapshot.optJSONObject("parameters")?.optJSONObject(screen)?.optJSONObject(id)
            if (schema.isNotEmpty()) {
                val groups = remember(id,schema) { schema.groupBy { WorkshopParameterLabels.field(id,it.optString("id")).group } }
                var group by remember(id,screen) { mutableStateOf(groups.keys.first()) }
                val currentGroup = group.takeIf { it in groups } ?: groups.keys.first()
                SettingsGroup(theme, "舞台参数 · " + if(screen=="front") "正屏" else "背屏") {
                    if(!parameterEnabled) Text("请先选择此版本舞台后调整",color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(12.dp))
                    if(groups.size>1) SettingsSelect(theme,"参数分类",value=currentGroup,options=groups.keys.map { TySettingOption(it,it) }){group=it}
                    for (field in groups[currentGroup].orEmpty()) {
                        val key = field.optString("id")
                        val display = WorkshopParameterLabels.field(id,key)
                        val label = display.title
                        val value = values?.opt(key) ?: field.opt("default")
                        val pool = WorkshopParameterLabels.pool(id,key)
                        when (field.optString("type")) {
                            "bool" -> SettingsSwitch(theme,label,checked=value == true,enabled=parameterEnabled){run("parameter",id,key,it)}
                            "number" -> {
                                val min = field.optDouble("min",0.0).toFloat()
                                val max = field.optDouble("max",1.0).toFloat()
                                val step = field.optDouble("step",0.01).toFloat()
                                val current = (value as? Number)?.toFloat()?.takeIf { it.isFinite() } ?: min
                                if(pool.isNotEmpty()) {
                                    val mask=current.toInt().coerceIn(0,(1 shl pool.size)-1)
                                    // Signed integer bit mask 0 means original automatic/full pool.
                                    // Selecting individual named options toggles only its own bit.
                                    var draft by remember(id,screen,key) { mutableIntStateOf(mask) }
                                    LaunchedEffect(mask){draft=mask}
                                    Text(label,color=theme.text,fontSize=14.sp,fontWeight=FontWeight.Medium,modifier=Modifier.padding(horizontal=12.dp,vertical=8.dp))
                                    SettingsAction(theme,"自动（全部）",detail=if(draft==0) "已选" else "",enabled=parameterEnabled){draft=0;run("parameter",id,key,draft)}
                                    pool.forEachIndexed { index,name ->
                                        val bit=1 shl index
                                        SettingsSwitch(theme,name,checked=(draft and bit)!=0,enabled=parameterEnabled){selected->
                                            draft=if(selected) draft or bit else draft and bit.inv()
                                            run("parameter",id,key,draft)
                                        }
                                    }
                                } else if(display.choices.isNotEmpty()) {
                                    // The original stores numeric option values, not string enum names.
                                    SettingsSelect(theme,label,value=current.toInt().toString(),options=display.choices.map { TySettingOption(it.key,it.value) },enabled=parameterEnabled){selected->selected.toIntOrNull()?.let{run("parameter",id,key,it)}}
                                } else if(min.isFinite()&&max.isFinite()&&min<max) {
                                    SettingsSlider(theme,title=label,value=current.coerceIn(min,max),min=min,max=max,step=step,unit=display.unit,enabled=parameterEnabled,onCommit={run("parameter",id,key,it.toDouble())})
                                }
                            }
                            "enum" -> {
                                val options = field.optJSONArray("values")
                                val list = if (options == null) emptyList() else List(options.length()) { options.optString(it) }.filter(String::isNotBlank)
                                if(list.isNotEmpty()) SettingsSelect(theme,label,value=value?.toString().orEmpty(),options=list.map { TySettingOption(it,display.choices[it]?:it) },enabled=parameterEnabled){run("parameter",id,key,it)}
                            }
                            "color" -> {
                                val current=value?.toString()?.takeIf { Regex("#[0-9a-fA-F]{6}").matches(it) } ?: field.optString("default")
                                // Existing native color picker provides HSV sliders + HEX, without a second theme system.
                                val colorNode=remember(id,key,current,parameterEnabled){
                                    val options=JSONArray(listOf(
                                        JSONObject().put("value","hue").put("label","色相"),
                                        JSONObject().put("value","saturation").put("label","饱和度"),
                                        JSONObject().put("value","brightness").put("label","亮度")))
                                    val model=JSONObject().put("id",key).put("kind","color").put("title",label)
                                        .put("value",current).put("disabled",!parameterEnabled).put("options",options)
                                    TySettingsPage.parse(JSONObject().put("nodes",JSONArray().put(model))).nodes.first()
                                }
                                SettingsColor(theme,colorNode){_,hex,_->if(parameterEnabled&&Regex("#[0-9a-fA-F]{6}").matches(hex))run("parameter",id,key,hex.lowercase())}
                            }
                        }
                    }
                }
            }
        }
        SettingsGroup(theme,"来源与开源许可") {
            WorkshopInfoRow(theme,"作者",manifest.optString("author"))
            WorkshopInfoRow(theme,"许可证",manifest.optString("license"))
            if(sourceUrl.isNotBlank())SettingsAction(theme,"原始项目",icon="external-link",onClick={openOriginal()})
            val betaSourceAvailable by produceState(false,context){
                value=withContext(Dispatchers.IO){
                    io.github.huleixin.tingyu.update.UpdateStateStore(context).getPreferredChannel("stable") in setOf("private_beta","testing")||
                        io.github.huleixin.tingyu.update.BetaSourceStore(context).list().isNotEmpty()
                }
            }
            if(betaSourceAvailable){
                SettingsAction(theme,"获取对应源码",hint="免费获取所收内测版本的对应源码",detail=if(openSource)"收起" else "",onClick={openSource=!openSource})
                if(openSource)BetaSourcePanel(null,rememberUpdateDialogColors(),explicitEntry=true)
            }else{
                SettingsAction(theme,"获取对应源码",hint="打开听屿对应源码发布页",icon="external-link",onClick={
                    val stableSourceUrl="https://github.com/huleixin/folia-rear-lyrics/releases"
                    if(runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(stableSourceUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}.isFailure){
                        clipboard.setText(AnnotatedString(stableSourceUrl));sourceError="无法打开浏览器，已复制对应源码发布页地址。"
                    }else sourceError=""
                })
            }
            SettingsAction(theme,"许可证与构建信息",detail=if(openTech)"收起" else sourceCommit.take(8),onClick={openTech=!openTech})
            if(openTech){
                val tech=buildString{
                    append("源码提交：").append(sourceCommit).append('\n')
                    append("原始项目：").append(sourceUrl).append('\n')
                    append("宿主 API：").append(manifest.optInt("hostApi")).append('\n')
                    append("资源版本：").append(manifest.optInt("versionCode")).append('\n')
                    val sha=row.optString("sha256");if(sha.isNotBlank())append("资源 SHA-256：").append(sha).append('\n')
                    append("声明式签名资源；渲染器由应用内置，不加载远程可执行代码。")
                    if(cleanNotes.isNotBlank())append('\n').append(cleanNotes)
                }
                SelectionContainer{Text(tech,color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(12.dp))}
                SettingsAction(theme,"复制构建信息",icon="copy",onClick={clipboard.setText(AnnotatedString(tech));sourceError="已复制构建信息"})
                SettingsAction(theme,"查看完整许可证及署名",onClick={showLicense=true})
            }
            if(sourceError.isNotBlank())Text(sourceError,color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(12.dp))
        }
        if(state.installed)SettingsGroup(theme,"舞台管理"){
            if(state.updateAvailable&&state.download.canDownload&&state.use.canUse&&!state.selected&&allowSelection)
                SettingsAction(theme,"使用已安装版本",onClick={run("select",id)})
            if(state.selected)SettingsAction(theme,"使用原有舞台",onClick={run("clear")})
            SettingsAction(theme,"卸载舞台",danger=true,onClick={confirmDelete=id})
        }
        if(showLicense)WorkshopLicenseDialog(id,theme,{showLicense=false})

    } else if (detailId != null) {
        WorkshopEmpty(theme,"舞台暂不可用","此舞台已不在当前列表中。")
    } else {
        WorkshopTabs(theme,tab,onTab)
        Spacer(Modifier.height(14.dp))
        if (tab == "discover") {
            if (directory.isEmpty()) {
                when {
                    !catalogReady -> WorkshopEmpty(theme,"舞台目录尚未开放","现有舞台可继续正常使用。")
                    busy -> WorkshopEmpty(theme,"正在加载舞台","",loading=true)
                    permissionError -> WorkshopEmpty(theme,"暂时无法访问舞台目录","当前授权不足，请检查授权状态。")
                    error.isNotBlank() || networkMessage.isNotBlank() -> WorkshopEmpty(theme,"舞台目录加载失败",networkMessage.ifBlank{workshopError(error)})
                    fresh -> WorkshopEmpty(theme,"暂时没有可下载的舞台","")
                    else -> WorkshopEmpty(theme,"等待加载舞台目录","点击右上角刷新重试。")
                }
            } else {
                if (error.isNotBlank() || networkMessage.isNotBlank()) Text(networkMessage.ifBlank{workshopError(error)},color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(bottom=10.dp))
                else if (!fresh && !busy) Text("目录尚未更新，请点击右上角刷新。",color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(bottom=10.dp))
                Column(verticalArrangement=Arrangement.spacedBy(10.dp)) {
                    directory.chunked(2).forEach { pair ->
                        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            pair.forEach { item ->
                                key(item.workshopId()) {
                                    val projected=record(item.workshopId());val displayed=projected.row?:item
                                    WorkshopCard(displayed,theme,size(displayed.optLong("size")),projected.cardStatus(),Modifier.weight(1f).fillMaxHeight()) { onDetail(item.workshopId()) }
                                }
                            }
                            if(pair.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }
        } else {
            val actualBytes = snapshot.optLong("localBytes", installed.sumOf { it.optLong("size") })
            Text("已安装 ${installed.size} 款 · 占用 ${size(actualBytes)}",color=theme.muted,fontSize=12.sp,
                modifier=Modifier.padding(start=4.dp,bottom=10.dp))
            if(installed.isEmpty() && tasks.none{it.optString("id")!="@catalog" && it.optString("phase")!="installed"}) {
                WorkshopEmpty(theme,"尚未安装扩展舞台","在发现舞台中选择喜欢的样式。",minHeight=132)
            } else SettingsGroup(theme,"我的扩展舞台") {
                installed.forEach { item ->
                    key(item.workshopId()) {
                        SettingsAction(theme,item.workshopName(),hint=item.workshopManifest().optString("versionName")+" · "+size(item.optLong("size")),detail=cardStatus(item)) { onDetail(item.workshopId()) }
                    }
                }
                tasks.filter { task -> task.optString("id") != "@catalog" && task.optString("phase") != "installed" &&
                    installed.none{it.workshopId()==task.optString("id")} }.forEach { task ->
                    val id = task.optString("id")
                    val known = directory.firstOrNull { it.workshopId() == id }
                    if(known!=null) SettingsAction(theme,known.workshopName(),detail=cardStatus(known)){onDetail(id)}
                }
            }
            builtInResources()
            Text("舞台导演、节奏联动、舞台池与个人预设可在原舞台样式设置中直接使用。",color=theme.muted,fontSize=12.sp,modifier=Modifier.padding(top=8.dp))
        }
    }
    confirmDelete?.let { id ->
        AlertDialog(onDismissRequest={confirmDelete=null},title={Text("卸载舞台？")},
            text={Text("将移除正屏与背屏共享的舞台资源；正在使用的屏幕会回退至可用舞台。个人参数会保留。")},
            confirmButton={TextButton(onClick={confirmDelete=null;onDetail(null);run("remove",id)}){Text("卸载")}},
            dismissButton={TextButton(onClick={confirmDelete=null}){Text("取消")}})
    }
}

@Composable
private fun WorkshopInfoRow(theme:TyPanelTheme,title:String,detail:String){
    SettingsItem(theme,title,trailing={Text(detail.ifBlank{"未提供"},color=theme.muted,fontSize=13.sp,textAlign=TextAlign.End,modifier=Modifier.widthIn(max=190.dp),maxLines=2,overflow=TextOverflow.Ellipsis)})
}

@Composable
private fun WorkshopLicenseDialog(id:String,theme:TyPanelTheme,onClose:()->Unit){
    val context=LocalContext.current
    val clipboard=LocalClipboardManager.current
    val assets=remember(id){when(id){
        "ext:cloudy.huanjing"->listOf("scene-shift-AGPL.txt","scene-shift-NOTICE.txt")
        "ext:zilux.pixel-journey"->listOf("pixel-journey-AGPL.txt","pixel-journey-NOTICE.txt")
        "ext:folium.moonfall"->listOf("moonfall-AGPL.txt","moonfall-NOTICE.txt")
        "ext:wjk.sweet-lyrics"->listOf("sweet-lyrics-MIT.txt","sweet-font-OFL.txt")
        else->emptyList()
    }}
    val text by produceState<String?>(null,id){value=withContext(Dispatchers.IO){assets.mapNotNull{file->runCatching{context.assets.open("public/licenses/workshop/$file").bufferedReader().use{it.readText().take(80_000)}}.getOrNull()}.joinToString("\n\n").ifBlank{"本地许可文本暂不可用；请通过对应源码入口获取完整许可证及署名。"}}}
    AlertDialog(onDismissRequest=onClose,title={Text("完整许可证及署名")},text={
        SelectionContainer{Text(text?:"正在读取许可信息…",color=theme.text,fontSize=12.sp,modifier=Modifier.heightIn(max=440.dp).verticalScroll(rememberScrollState()))}
    },confirmButton={TextButton(onClick=onClose){Text("关闭")}},dismissButton={TextButton(enabled=text!=null,onClick={clipboard.setText(AnnotatedString(text.orEmpty()))}){Text("复制全部")}})
}

@Composable
private fun WorkshopTabs(theme: TyPanelTheme, tab: String, onTab:(String)->Unit) {
    val palette=LocalInterfacePalette.current
    val shape=RoundedCornerShape(50)
    Row(Modifier.fillMaxWidth().clip(shape).background(palette.subtle).padding(3.dp).selectableGroup(),
        horizontalArrangement=Arrangement.spacedBy(3.dp)) {
        listOf("discover" to "发现舞台","mine" to "我的舞台").forEach { (id,label) ->
            val selected=tab==id
            Box(Modifier.weight(1f).heightIn(min=44.dp).clip(shape)
                .background(if(selected)palette.choiceSurface else androidx.compose.ui.graphics.Color.Transparent)
                .selectable(selected=selected, role=Role.Tab, onClick={onTab(id)})
                .padding(horizontal=8.dp,vertical=9.dp), contentAlignment=Alignment.Center) {
                Text(label,color=if(selected)palette.choiceInk else theme.text,fontWeight=FontWeight.Medium,
                    fontSize=14.sp,textAlign=TextAlign.Center)
            }
        }
    }
}

@Composable
private fun WorkshopEmpty(theme:TyPanelTheme,title:String,hint:String,loading:Boolean=false,minHeight:Int=220) {
    Column(Modifier.fillMaxWidth().heightIn(min=minHeight.dp).padding(horizontal=14.dp,vertical=24.dp),
        verticalArrangement=Arrangement.spacedBy(9.dp,Alignment.CenterVertically),horizontalAlignment=Alignment.CenterHorizontally) {
        if(loading) CircularProgressIndicator(Modifier.size(24.dp),color=theme.accent,strokeWidth=2.dp)
        else PageIcon("layers",theme.muted.copy(alpha=.65f),Modifier.size(32.dp))
        Text(title,color=theme.text,fontSize=15.sp,fontWeight=FontWeight.Medium,textAlign=TextAlign.Center)
        if(hint.isNotBlank()) Text(hint,color=theme.muted,fontSize=12.sp,textAlign=TextAlign.Center)
    }
}

@Composable
private fun WorkshopCard(item:JSONObject,theme:TyPanelTheme,size:String,status:String,modifier:Modifier,onClick:()->Unit) {
    val shape=RoundedCornerShape(13.dp)
    val manifest=item.workshopManifest()
    Column(modifier.clip(shape).background(theme.card).border(.75.dp,theme.line,shape)
        .clickable(role=Role.Button,onClick=onClick).padding(8.dp),verticalArrangement=Arrangement.spacedBy(7.dp)) {
        WorkshopPreviewImage(item.optJSONObject("preview"),theme,item.workshopName())
        Text(item.workshopName(),color=theme.text,fontSize=14.sp,fontWeight=FontWeight.SemiBold,
            maxLines=2,overflow=TextOverflow.Ellipsis)
        val description=manifest.optString("description")
        if(description.isNotBlank()) Text(description,color=theme.muted,fontSize=12.sp,maxLines=2,overflow=TextOverflow.Ellipsis)
        Text(manifest.optString("versionName")+" · "+size,color=theme.muted,fontSize=11.sp)
        Text(status,color=theme.text,fontSize=12.sp,fontWeight=FontWeight.Medium,maxLines=2,overflow=TextOverflow.Ellipsis)
    }
}

private const val WorkshopPreviewLimit=24*1024
private val workshopBitmaps=LruCache<String,ImageBitmap>(4)

/** Defense-in-depth for an inline catalogue image. Native signature verification precedes UI projection. */
internal fun decodeWorkshopPreview(mime:String,width:Int,height:Int,sha:String,encoded:String):ImageBitmap? {
    if(mime!="image/webp"||width!=320||height!=200||!Regex("[0-9a-f]{64}").matches(sha)||encoded.length !in 24..(WorkshopPreviewLimit*4/3)||encoded.length%4!=0)return null
    return runCatching {
        val bytes=Base64.decode(encoded,Base64.NO_WRAP)
        if(bytes.size !in 20..WorkshopPreviewLimit||Base64.encodeToString(bytes,Base64.NO_WRAP)!=encoded)return null
        // Reuse the signature catalogue's strict static WebP policy here; never maintain a
        // second subtly divergent chunk parser in Compose. Native rejects metadata, animation,
        // arbitrary chunks, invalid dimensions, magic and trailing payload; allows verified static alpha.
        validateWorkshopPreviewWebP(bytes)
        val digest=MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){"%02x".format(it.toInt() and 255)}
        if(digest!=sha)return null
        workshopBitmaps.get(sha)?.let { return it }
        val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
        BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
        if(bounds.outWidth!=320||bounds.outHeight!=200||(bounds.outMimeType!=null&&bounds.outMimeType!="image/webp"))return null
        val bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.size) ?: return null
        if(bitmap.width!=320||bitmap.height!=200){bitmap.recycle();return null}
        bitmap.asImageBitmap().also{workshopBitmaps.put(sha,it)}
    }.getOrNull()
}

@Composable
private fun WorkshopPreviewImage(preview:JSONObject?,theme:TyPanelTheme,name:String,modifier:Modifier=Modifier) {
    val sha=preview?.optString("sha256").orEmpty()
    val encoded=preview?.optString("base64").orEmpty()
    val mime=preview?.optString("mime").orEmpty()
    val width=preview?.optInt("width")?:0
    val height=preview?.optInt("height")?:0
    // Key the produced state by signed identity AND bounded input; a previous card's decoded pixels
    // can never remain visible while another preview is verifying. Decode/hash on Dispatchers.Default.
    val bitmap=key(sha,encoded,mime,width,height){
        val result by produceState<ImageBitmap?>(initialValue=null) {
            value=withContext(Dispatchers.Default){decodeWorkshopPreview(mime,width,height,sha,encoded)}
        }
        result
    }
    Box(modifier.fillMaxWidth().aspectRatio(1.6f).clip(RoundedCornerShape(9.dp)).background(theme.surface),contentAlignment=Alignment.Center){
        if(bitmap!=null) Image(bitmap=bitmap,contentDescription="$name 实际舞台预览",modifier=Modifier.fillMaxSize(),contentScale=ContentScale.Fit)
        else Column(horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(4.dp)) {
            PageIcon("image",theme.muted.copy(alpha=.65f),Modifier.size(22.dp))
            Text("暂无预览",color=theme.muted,fontSize=11.sp,textAlign=TextAlign.Center)
        }
    }
}

private fun workshopError(code: String): String = when {
    code == "catalog_io" || code == "download_io" || code == "download_authorization_unavailable" || code.startsWith("network_") || code.startsWith("http_") -> "网络或服务暂时不可用，请重试"
    code == "busy" -> "已有下载任务正在进行，请稍后重试"
    code == "not_configured" -> "舞台下载服务尚未开放"
    code == "expired" || code == "catalog_expired" -> "目录已过期，请刷新"
    code == "permission" || code == "entitlement" || code == "pro_required" || code == "not_entitled" -> "当前授权暂不支持使用此舞台"
    code == "storage" || code == "storage_limit" -> "无法保存舞台，请检查本机空间"
    code == "storage_integrity" -> "本地舞台缓存校验异常，请刷新重试"
    code == "canceled" -> "已取消"
    code == "incompatible" -> "此舞台与当前版本或屏幕不兼容"
    code == "revoked" -> "此舞台已撤回，无法继续使用"
    else -> "舞台校验或操作未通过，请刷新后重试"
}
