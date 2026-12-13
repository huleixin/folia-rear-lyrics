package io.github.huleixin.tingyu.chrome

import android.graphics.BitmapFactory
import android.content.SharedPreferences
import android.net.Uri
import android.webkit.*
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import io.github.huleixin.tingyu.StandbyMedia
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONObject
import java.io.ByteArrayInputStream
import kotlin.math.max
import kotlin.math.roundToInt
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.IntOffset

@Composable internal fun RearStandbyRow() {
    val c=LocalContext.current.applicationContext
    var show by rememberSaveable { mutableStateOf(false) }
    var saved by remember { mutableStateOf(StandbyMedia.current(c)) }
    val prefs = remember(c) { StandbyMedia.preferences(c) }
    var sync by remember(prefs) { mutableStateOf(prefs.getString(StandbyMedia.SYNC_KEY, null)) }
    DisposableEffect(prefs) {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key == StandbyMedia.SYNC_KEY || key == StandbyMedia.SELECTION_KEY) {
                sync = prefs.getString(StandbyMedia.SYNC_KEY, null)
            }
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        sync = prefs.getString(StandbyMedia.SYNC_KEY, null)
        onDispose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    val cover by produceState<android.graphics.Bitmap?>(null,saved) {
        value=withContext(Dispatchers.IO){runCatching { StandbyMedia.open(c,saved,"poster").use {
            BitmapFactory.decodeStream(it,null,BitmapFactory.Options().apply {inSampleSize=4})
        } }.getOrNull()}
    }
    Row(Modifier.fillMaxWidth().chromeClickable(corner=12.dp){show=true}.padding(14.dp),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
        val shape=RoundedCornerShape(8.dp)
        Canvas(Modifier.size(64.dp,39.dp).clip(shape).background(PageMuted.copy(alpha=.15f))){
            cover?.let { bmp ->
                val w=bmp.width;val h=bmp.height
                val scale=max(size.width/w,size.height/h)*saved.optDouble("zoom",1.0).toFloat()
                val width=(w*scale).roundToInt();val height=(h*scale).roundToInt()
                drawImage(bmp.asImageBitmap(),dstOffset=IntOffset(((size.width-width)*saved.optDouble("x",.5)).roundToInt(),
                    ((size.height-height)*saved.optDouble("y",.5)).roundToInt()),dstSize=IntSize(width,height))
            }
        }
        Column(Modifier.weight(1f)){
            Text("待机画面",color=PageInk,fontSize=15.sp)
            Text(if(saved.optString("id")=="default")"夜海小岛" else "自定义壁纸",color=PageMuted,fontSize=12.sp)
            if (saved.has("revision")) {
                Text(when (sync) {
                    "playing" -> "已在背屏播放"
                    "displayed" -> "已同步到背屏"
                    "loading" -> "正在同步到背屏…"
                    else -> "已保存，等待背屏唤醒或结束播放"
                },color=PageMuted,fontSize=12.sp)
            }
        }
        PageIcon("chevron-right",PageMuted,Modifier.size(18.dp))
    }
    if(show) StandbyEditor(saved){ latest -> if(latest!=null)saved=latest; show=false }
}

private const val ORIGIN="https://standby.invalid"
private class PreviewClient(val context:android.content.Context,val media:JSONObject):WebViewClient(){
    override fun shouldOverrideUrlLoading(v:WebView,r:WebResourceRequest)=true
    override fun shouldInterceptRequest(v:WebView,r:WebResourceRequest):WebResourceResponse {
        fun missing()=WebResourceResponse("text/plain","utf-8",404,"Not found",emptyMap(),ByteArrayInputStream(byteArrayOf()))
        if(r.url.host!="standby.invalid")return missing()
        return try{
            when(val path=r.url.path){
                "/preview.html","/surface.js" -> WebResourceResponse(if(path.endsWith(".js"))"text/javascript" else "text/html","utf-8",context.assets.open("standby"+path))
                "/media/"+media.getString("id")+"/poster" -> WebResourceResponse("image/jpeg",null,StandbyMedia.open(context,media,"poster"))
                "/media/"+media.getString("id")+"/motion" -> {
                    val stream=StandbyMedia.open(context,media,"motion")
                    val size=stream.available().toLong()
                    val from=r.requestHeaders.entries.firstOrNull { it.key.equals("Range",true) }?.value
                        ?.let { Regex("bytes=(\\d+)-").find(it)?.groupValues?.get(1)?.toLongOrNull() }
                    if(from!=null && from in 0 until size){
                        stream.skip(from)
                        WebResourceResponse(media.getString("mime"),null,206,"Partial Content",mapOf("Accept-Ranges" to "bytes","Content-Range" to "bytes $from-${size-1}/$size","Content-Length" to (size-from).toString()),stream)
                    }else WebResourceResponse(media.getString("mime"),null,200,"OK",mapOf("Content-Length" to size.toString(),"Accept-Ranges" to "bytes"),stream)
                }
                else->missing()
            }
        }catch(_:Exception){missing()}
    }

}

@Composable private fun StandbyEditor(saved:JSONObject,close:(JSONObject?)->Unit){
    val c=LocalContext.current.applicationContext
    val scope=rememberCoroutineScope()
    var draftJson by rememberSaveable { mutableStateOf(saved.toString()) }
    var loop by rememberSaveable { mutableStateOf(saved.optBoolean("loop", true)) }
    val draft=remember(draftJson){JSONObject(draftJson)}
    var reset by remember { mutableIntStateOf(0) }
    var busy by remember {mutableStateOf(false)}
    val importProgress = remember { MutableStateFlow<StandbyMedia.ImportProgress?>(null) }
    val importing by importProgress.collectAsState()
    var message by rememberSaveable {mutableStateOf("")}
    var web by remember {mutableStateOf<WebView?>(null)}
    var previewReady by remember(draftJson,reset){mutableStateOf(false)}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,web){
        val v=web
        val observer=LifecycleEventObserver{_,event->
            if(event==Lifecycle.Event.ON_PAUSE){v?.evaluateJavascript("window.surfaceStop?.()",null);v?.onPause()}
            if(event==Lifecycle.Event.ON_RESUME){v?.onResume();v?.evaluateJavascript("window.resumePreview?.()",null)}
        };lifecycle.addObserver(observer);onDispose{lifecycle.removeObserver(observer)}
    }
    fun discardDraft(){val id=draft.optString("id");if(id!=saved.optString("id"))StandbyMedia.discard(c,id)}
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()){uri:Uri?->
        if(uri!=null && !busy){
            busy=true
            importProgress.value=StandbyMedia.ImportProgress(StandbyMedia.ImportStage.Reading)
            scope.launch {
                try {
                    val item = withContext(Dispatchers.IO) {
                        val job = coroutineContext[Job]
                        StandbyMedia.import(c,uri) {
                            job?.ensureActive()
                            importProgress.value = it
                        }
                    }
                    discardDraft()
                    draftJson = item.toString()
                    message = if (item.optString("kind") == "photo") "将作为静态图片使用" else ""
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    message = e.message ?: "素材读取失败，请重新选择"
                } finally {
                    importProgress.value = null
                    busy = false
                }
            }
        }
    }
    fun cancel(){if(!busy){discardDraft();close(null)}}
    val theme=settingsFlowTheme()
    Dialog(onDismissRequest={cancel()},properties=DialogProperties(usePlatformDefaultWidth=false)){
        Column(Modifier.fillMaxWidth(.94f).widthIn(max=540.dp)
            .clip(RoundedCornerShape(20.dp)).background(theme.card.copy(alpha=1f))
            .verticalScroll(rememberScrollState()).padding(horizontal=18.dp,vertical=16.dp),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text("待机画面",color=theme.text,fontSize=22.sp,fontWeight=androidx.compose.ui.text.font.FontWeight.Bold)
            key(draftJson,reset){
                AndroidView(factory={ctx->WebView(ctx).apply{
                    setBackgroundColor(android.graphics.Color.BLACK);settings.javaScriptEnabled=true;settings.allowFileAccess=false
                    settings.allowContentAccess=false;settings.mediaPlaybackRequiresUserGesture=false
                    val client=PreviewClient(c,draft)
                    webViewClient=object:WebViewClient(){
                        override fun shouldInterceptRequest(v:WebView,r:WebResourceRequest)=client.shouldInterceptRequest(v,r)
                        override fun shouldOverrideUrlLoading(v:WebView,r:WebResourceRequest)=true
                        override fun onPageFinished(v:WebView,u:String){if (web === v && u == ORIGIN + "/preview.html") {
                            v.evaluateJavascript("paint($draft)") { if (web === v) previewReady = true }
                        }}
                    }
                    setOnTouchListener{v,_->v.parent?.requestDisallowInterceptTouchEvent(true);false}
                    web=this;loadUrl(ORIGIN+"/preview.html")
                }},onRelease={it.stopLoading();it.destroy()},modifier=Modifier.fillMaxWidth().aspectRatio(976f/596f).clip(RoundedCornerShape(16.dp)))
            }
            val dynamic=draft.optString("kind")!="photo"
            val format=when(draft.optString("kind")){
                "video" -> "视频"
                "animation" -> "动图"
                else -> "图片"
            }
            val duration=if(dynamic)" · "+((draft.optLong("duration")+999)/1000)+" 秒" else ""
            Text(format+duration,color=theme.muted,fontSize=12.sp)
            Text("拖动或双指调整裁剪。息屏显示封面。",color=theme.muted,fontSize=12.sp)
            if(dynamic){
                RearSegments(listOf(
                    NativePageItem("once","播放一次","","","once","","",busy,!loop),
                    NativePageItem("loop","循环播放","","","loop","","",busy,loop),
                )){action,_,_->loop=action=="loop"}
            }
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)){
                DialogButton(theme,"更换素材",false,false,Modifier.weight(1f),enabled=!busy){
                    picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                }
                DialogButton(theme,"恢复默认",false,false,Modifier.weight(1f),enabled=!busy){
                    discardDraft()
                    val defaults=StandbyMedia.defaults()
                    draftJson=defaults.toString();loop=defaults.getBoolean("loop");reset++;message=""
                }
            }
            if (busy) {
                val progress = importing
                val percentage = progress?.percent
                val label = when (progress?.stage) {
                    StandbyMedia.ImportStage.Reading -> if (percentage == null) "正在导入素材…" else "正在导入素材 · $percentage%"
                    StandbyMedia.ImportStage.Preparing -> "正在准备预览…"
                    null -> "正在保存…"
                }
                Text(label,color=theme.muted,fontSize=12.sp)
                if (percentage == null) LinearProgressIndicator(Modifier.fillMaxWidth(), color=theme.accent, trackColor=theme.accent.copy(alpha=.18f))
                else LinearProgressIndicator(progress={percentage/100f}, modifier=Modifier.fillMaxWidth(), color=theme.accent, trackColor=theme.accent.copy(alpha=.18f))
            } else if(message.isNotBlank()) Text(message,color=theme.muted,fontSize=12.sp)
            Row(Modifier.fillMaxWidth().padding(top=4.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
                DialogButton(theme,"取消",false,false,Modifier.weight(1f),enabled=!busy){cancel()}
                DialogButton(theme,"保存",true,false,Modifier.weight(1f),enabled=!busy&&previewReady) save@{
                    if (busy || !previewReady) return@save
                    val v=web?:return@save
                    busy=true
                    v.evaluateJavascript("surface.crop()"){result->
                        scope.launch{
                            try {
                                val crop=JSONObject(result)
                                val next=JSONObject(draftJson).put("loop",loop)
                                for(k in listOf("x","y","zoom"))next.put(k,crop.getDouble(k))
                                val committed=withContext(Dispatchers.IO){StandbyMedia.save(c,next)}
                                close(committed)
                            }catch(_:Exception){message="保存失败，请重试"}finally{busy=false}
                        }
                    }
                }
            }
        }
    }
}
