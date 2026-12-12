package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.CachePolicy
import coil.request.ImageRequest
import com.getcapacitor.BridgeActivity
import io.github.huleixin.tingyu.FoliaFnMusicPlugin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable internal fun ProviderRow(theme: TyPanelTheme, node: TySettingNode, action: PageAction) {
    val brand = remember(node.value, theme.accent) {
        runCatching { Color(android.graphics.Color.parseColor(node.value)) }.getOrDefault(theme.accent)
    }
    val warning = node.placeholder == "auth-required" || node.placeholder == "network-error"
    Row(Modifier.fillMaxWidth().heightIn(min = 72.dp).chromeClickable(role = Role.Button) {
        if (!node.disabled) action(TySettingEvent.action(node.action), "", 0.0)
    }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.size(38.dp).background(brand, RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
            Text(node.icon, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(node.title, color = theme.text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            Text(node.hint, color = if (warning) theme.danger else theme.muted, fontSize = 12.sp, lineHeight = 16.sp)
        }
        if (node.disabled || node.placeholder == "resolving") {
            CircularProgressIndicator(Modifier.size(16.dp), color = theme.accent, strokeWidth = 2.dp)
        }
        Box(Modifier.widthIn(min = 68.dp).background(theme.accent, RoundedCornerShape(22.dp))
            .padding(horizontal = 9.dp, vertical = 7.dp), contentAlignment = Alignment.Center) {
            Text(node.detail, color = theme.surface, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable internal fun AccountQr(node: TySettingNode) = key(node.value) {
    if (node.value.startsWith("data:image/svg+xml")) LocalAccountQr(node)
    else AccountRasterQr(node)
}

// qrImage.js uses the packaged encoder's M/h/v/z runs and includes the four-module quiet
// zone. Use the existing Android vector parser, never send this image to a remote service.
@Composable private fun LocalAccountQr(node: TySettingNode) {
    val decoded by produceState<Result<NativeSettingsSvg>?>(null, node.value) {
        value = withContext(Dispatchers.Default) {
            runCatching {
                require(node.value.length <= 512 * 1024)
                val payload = node.value.substringAfter(',')
                val xml = if (node.value.substringBefore(',').contains(";base64")) {
                    android.util.Base64.decode(payload, android.util.Base64.DEFAULT).toString(Charsets.UTF_8)
                } else android.net.Uri.decode(payload)
                NativeSettingsSvg(xml, "#000000").also { require(it.hasContent) }
            }
        }
    }
    Box(Modifier.fillMaxWidth().padding(8.dp), contentAlignment = Alignment.Center) {
        val vector = decoded?.getOrNull()
        val paint = remember { android.graphics.Paint().apply { isAntiAlias = false } }
        Canvas(Modifier.size(230.dp).background(Color.White, RoundedCornerShape(12.dp))
            .padding(12.dp).semantics { contentDescription = node.title }) {
            if (vector != null) drawIntoCanvas { target ->
                vector.draw(target.nativeCanvas, SettingRect(0f, 0f, size.width, size.height), 1f, paint)
            }
        }
        if (decoded == null) CircularProgressIndicator()
        else if (vector == null) Text("二维码加载失败，请刷新", color = Color.Black)
    }
}

@Composable private fun AccountRasterQr(node: TySettingNode) {
    val context = LocalContext.current
    var failed by remember(node.value) { mutableStateOf(false) }
    val data = pageImage(node.value)
    val request = remember(data) {
        val builder = if (data is ImageRequest) data.newBuilder() else ImageRequest.Builder(context).data(data)
        builder.memoryCachePolicy(CachePolicy.DISABLED).diskCachePolicy(CachePolicy.DISABLED)
            .networkCachePolicy(CachePolicy.ENABLED).crossfade(false).build()
    }
    Box(Modifier.fillMaxWidth().padding(8.dp), contentAlignment = Alignment.Center) {
        AsyncImage(model = request, contentDescription = node.title, onError = { failed = true },
            modifier = Modifier.size(230.dp).background(Color.White, RoundedCornerShape(12.dp)).padding(12.dp))
        if (failed) Text("二维码加载失败，请刷新", color = Color.Black)
    }
}

@Composable internal fun ServerConnection(theme: TyPanelTheme, node: TySettingNode, action: PageAction) {
    val activity = LocalContext.current as? BridgeActivity
    val scope = rememberCoroutineScope()
    val currentAction by rememberUpdatedState(action)
    val values = remember { mutableStateMapOf<String, String>() }
    var busy by remember { mutableStateOf(false) }
    val fallback = mapOf("base" to node.value, "username" to node.detail)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        node.options.forEach { field ->
            val secret = field.value == "password"
            OutlinedTextField(
                value = values[field.value] ?: fallback[field.value].orEmpty(),
                onValueChange = { values[field.value] = it }, label = { Text(field.label) },
                placeholder = { Text(field.subtitle) }, singleLine = true, enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = when (field.value) {
                    "password" -> KeyboardType.Password
                    "base" -> KeyboardType.Uri
                    else -> KeyboardType.Text
                }),
                visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
                colors = OutlinedTextFieldDefaults.colors(focusedTextColor = theme.text, unfocusedTextColor = theme.text,
                    unfocusedLabelColor = theme.muted, focusedLabelColor = theme.accent,
                    focusedBorderColor = theme.accent, unfocusedBorderColor = theme.line),
            )
        }
        if (node.hint.isNotEmpty() && !busy) Text(node.hint, color = theme.danger)
        Button(modifier = Modifier.fillMaxWidth(), enabled = !busy && node.options.all {
            !(values[it.value] ?: fallback[it.value]).isNullOrBlank()
        }, onClick = {
            if (busy) return@Button
            busy = true
            val plugin = activity?.bridge?.getPlugin("FoliaFnMusic")?.instance as? FoliaFnMusicPlugin
            val base = (values["base"] ?: node.value).trim()
            val user = (values["username"] ?: node.detail).trim()
            val secret = values.remove("password").orEmpty().trim()
            scope.launch {
                val result = withContext(Dispatchers.IO) { plugin?.connectServer(base, user, secret) ?: "unavailable" }
                busy = false
                currentAction(TySettingEvent.action(node.action), result, 0.0)
            }
        }) { Text(if (busy) "正在登录…" else node.title) }
    }
}
