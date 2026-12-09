package io.github.huleixin.tingyu.chrome

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.zIndex
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SupportSheets.kt
// 「支持与交流」的两个原生页面（请作者喝杯咖啡 / 加入听屿交流群）。
// 视觉令牌与 TyPanelTheme + InterfacePalette 一一对应，自动适配经典、冰川及深浅色、手机与平板。

private val sheetTheme @Composable get() = TyPanelTheme.from(LocalInterfacePalette.current)

internal data class SupportCopy(
    val coffeeTitle: String, val coffeeDescription: String, val channelWechat: String, val channelAlipay: String,
    val qrMissing: String, val saveQr: String, val qrSaved: String, val qrSavedAppDir: String, val qrSaveFailed: String,
    val voluntary: String, val communityTitle: String, val communityDescription: String, val groupLabel: String,
    val groupMissing: String, val joinGroup: String, val copyGroup: String, val groupCopied: String, val joinFallback: String)

internal fun parseSupportCopy(json: String?): SupportCopy {
    // Matches zh-CN.ts; only used if the settings packet did not carry its copy.
    val fallback = SupportCopy("请作者喝杯咖啡", "听屿由个人独立开发与维护。如果你喜欢这个小小的音乐角落，欢迎请作者喝杯咖啡 ☕",
        "微信赞赏", "支付宝", "赞赏码即将上线，敬请期待", "保存赞赏码", "已保存到相册「Pictures/听屿」", "未授予存储权限，已保存到应用目录",
        "保存失败，请重试", "赞赏完全自愿，不影响听屿任何功能。", "加入听屿交流群", "欢迎来聊聊音乐、反馈问题、分享建议，也可以第一时间了解听屿的新功能。",
        "听屿 QQ 交流群", "交流群正在筹备中，敬请期待", "一键加入 QQ 群", "复制群号", "群号已复制，可在 QQ 中搜索加入",
        "无法打开 QQ，已复制群号，请在 QQ 中搜索加入")
    if (json.isNullOrBlank()) return fallback
    return try {
        val o = JSONObject(json)
        SupportCopy(o.optString("coffeeTitle", fallback.coffeeTitle), o.optString("coffeeDescription", fallback.coffeeDescription),
            o.optString("channelWechat", fallback.channelWechat), o.optString("channelAlipay", fallback.channelAlipay),
            o.optString("qrMissing", fallback.qrMissing), o.optString("saveQr", fallback.saveQr),
            o.optString("qrSaved", fallback.qrSaved), o.optString("qrSavedAppDir", fallback.qrSavedAppDir),
            o.optString("qrSaveFailed", fallback.qrSaveFailed), o.optString("voluntary", fallback.voluntary),
            o.optString("communityTitle", fallback.communityTitle), o.optString("communityDescription", fallback.communityDescription),
            o.optString("groupLabel", fallback.groupLabel), o.optString("groupMissing", fallback.groupMissing),
            o.optString("joinGroup", fallback.joinGroup), o.optString("copyGroup", fallback.copyGroup),
            o.optString("groupCopied", fallback.groupCopied), o.optString("joinFallback", fallback.joinFallback))
    } catch (_: Exception) { fallback }
}

@Composable internal fun SupportSheets(kind: String, copyJson: String?, onDismiss: () -> Unit, onReturnAndExperience: (() -> Unit)? = null) {
    val copy = remember(kind, copyJson) { parseSupportCopy(copyJson) }
    when (kind) {
        "coffee" -> SupportCoffeeSheet(copy, onDismiss, onReturnAndExperience)
        "group" -> SupportGroupSheet(copy, onDismiss)
    }
}

@Composable internal fun SupportSheetLayer(kind: String?, copyJson: String?, light: Boolean, onDismiss: () -> Unit) {
    if(kind!=null)Box(Modifier.fillMaxSize().zIndex(9f)){SupportSheets(kind,copyJson,onDismiss)}
}

@Composable private fun SupportCoffeeSheet(copy: SupportCopy, onDismiss: () -> Unit, onReturnAndExperience: (() -> Unit)? = null) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var channel by remember { mutableStateOf(0) } // 0 = 微信赞赏, 1 = 支付宝
    var saving by remember { mutableStateOf(false) }
    var zoomQr by remember { mutableStateOf(false) }
    val qrRes = if (channel == 0) SupportConfig.wechatRewardQr else SupportConfig.alipayQr
    val channelTag = if (channel == 0) "wechat" else "alipay"
    fun announce(ok: Boolean) {
        saving = false
        toast(context, if (ok) copy.qrSaved else copy.qrSaveFailed)
    }
    // Android 9 及以下才需要存储权限；其余版本一律 MediaStore，零权限。
    val legacySave = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        scope.launch(Dispatchers.IO) {
            val ok = if (granted) writeQrToMediaStore(context, qrRes, SupportLinks.qrFileName(channelTag))
            else writeQrToAppDir(context, qrRes, SupportLinks.qrFileName(channelTag))
            withContext(Dispatchers.Main) {
                if (granted) announce(ok) else { saving = false; toast(context, if (ok) copy.qrSavedAppDir else copy.qrSaveFailed) }
            }
        }
    }
    fun save() {
        if (qrRes == 0 || saving) return
        saving = true
        if (Build.VERSION.SDK_INT >= 29 || ContextCompat.checkSelfPermission(context, android.Manifest.permission.WRITE_EXTERNAL_STORAGE) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED) {
            scope.launch(Dispatchers.IO) {
                val ok = writeQrToMediaStore(context, qrRes, SupportLinks.qrFileName(channelTag))
                withContext(Dispatchers.Main) { announce(ok) }
            }
        } else legacySave.launch(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)
    }
    val theme = sheetTheme
    SettingsFullScreenFrame(theme, copy.coffeeTitle, "", onDismiss) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(999.dp)).background(theme.card), contentAlignment = Alignment.Center) {
                PageIcon("coffee", theme.text, Modifier.size(22.dp))
            }
            Spacer(Modifier.height(10.dp))
            Text(copy.coffeeDescription, color = theme.muted, fontSize = 12.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)
            Spacer(Modifier.height(16.dp))
            LiquidChoiceRow(listOf(copy.channelWechat, copy.channelAlipay), channel, theme) { channel = it }
            Spacer(Modifier.height(14.dp))
            if (qrRes != 0) Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White).padding(14.dp), contentAlignment = Alignment.Center) {
                Image(painterResource(qrRes), null, Modifier.fillMaxWidth().widthIn(max = 300.dp).heightIn(max = 300.dp).combinedClickable(onClick = { zoomQr = true }, onLongClick = { save() }), contentScale = ContentScale.Fit)
            } else Box(Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(16.dp)).background(theme.card)
                .border(1.dp, theme.line, RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    PageIcon("coffee", theme.muted, Modifier.size(26.dp))
                    Text(copy.qrMissing, color = theme.muted, fontSize = 12.sp)
                }
            }
            Spacer(Modifier.height(16.dp))
            val enabled = qrRes != 0 && !saving
            Box(Modifier.fillMaxWidth().height(46.dp).clip(RoundedCornerShape(12.dp))
                .background(if (enabled) theme.accent.copy(alpha = 0.16f) else theme.card)
                .border(1.dp, theme.accent.copy(alpha = 0.45f), RoundedCornerShape(12.dp))
                .clickable(enabled = enabled) { save() }, contentAlignment = Alignment.Center) {
                Text(copy.saveQr, color = if (enabled) theme.accent else theme.muted, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            }
            Spacer(Modifier.height(10.dp))
            Text(if (onReturnAndExperience != null) "金额随心，每一份喜欢都值得感谢。\n捐赠完全自愿，无论是否捐赠，均不影响听屿任何播放器风格的使用。" else copy.voluntary, color = theme.muted, fontSize = 11.sp, lineHeight = 17.sp, textAlign = TextAlign.Center)
            if (onReturnAndExperience != null) {
                Spacer(Modifier.height(16.dp))
                Box(Modifier.fillMaxWidth().height(48.dp).clip(RoundedCornerShape(12.dp))
                    .background(theme.accent.copy(alpha = .16f)).clickable(onClick = onReturnAndExperience), contentAlignment = Alignment.Center) {
                    Text("返回并体验", color = theme.text, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
    if (zoomQr && qrRes != 0) Dialog(onDismissRequest = { zoomQr = false }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxWidth().padding(20.dp).clip(RoundedCornerShape(20.dp)).background(Color.White).padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            Image(painterResource(qrRes), copy.saveQr, Modifier.fillMaxWidth().combinedClickable(onClick = { zoomQr = false }, onLongClick = { save() }), contentScale = ContentScale.Fit)
            Text(copy.saveQr, color = Color.Black, modifier = Modifier.clickable { save() }.padding(16.dp))
        }
    }
}

@Composable
internal fun SupportGroupSheet(
    copy: SupportCopy,
    onDismiss: () -> Unit,
    overrideSnapshot: CommunityGroupsSnapshot? = null,
    onJoinGroup: ((Context, CommunityGroupInfo) -> Boolean)? = null,
) {
    val context = LocalContext.current
    val palette = LocalInterfacePalette.current
    val theme = sheetTheme
    var groupsState by remember(overrideSnapshot) {
        mutableStateOf(
            if (overrideSnapshot != null) {
                CommunityGroupsState(overrideSnapshot, CommunityGroupsSource.CACHE, 0L)
            } else {
                CommunityGroupsRepository.loadCachedOrDefault(context)
            },
        )
    }
    var fallbackDialogGroup by remember { mutableStateOf<CommunityGroupInfo?>(null) }

    LaunchedEffect(overrideSnapshot) {
        if (overrideSnapshot == null) {
            groupsState = CommunityGroupsRepository.refreshIfNeeded(context)
        }
    }

    fun copyGroupNumber(group: CommunityGroupInfo, showToast: Boolean = true) {
        val number = SupportLinks.normalizeGroupId(group.groupNumber)
        if (number.isEmpty()) return
        val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        manager?.setPrimaryClip(ClipData.newPlainText(group.name.ifBlank { copy.groupLabel }, number))
        if (showToast) toast(context, "${group.name} 群号已复制，可在 QQ 中搜索加入")
    }

    fun handleJoin(group: CommunityGroupInfo) {
        if (group.status == CommunityGroupStatus.FULL) return
        val launcher = onJoinGroup ?: ::openQqGroup
        val qqPresent = onJoinGroup != null || isQqAppInstalled(context)
        if (!qqPresent) {
            copyGroupNumber(group, showToast = false)
            fallbackDialogGroup = group
            return
        }
        val opened = launcher(context, group)
        if (!opened) {
            copyGroupNumber(group, showToast = false)
            fallbackDialogGroup = group
        }
    }

    val snapshot = groupsState.snapshot
    val visibleGroups = snapshot.groups
    val firstAvailableGroup = remember(visibleGroups) {
        visibleGroups.firstOrNull { it.status != CommunityGroupStatus.FULL }
    }

    SettingsFullScreenFrame(theme, copy.communityTitle, "", onDismiss) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(999.dp)).background(theme.card), contentAlignment = Alignment.Center) {
                PageIcon("messages-square", theme.text, Modifier.size(22.dp))
            }
            Spacer(Modifier.height(10.dp))
            Text(
                copy.communityDescription,
                color = theme.muted,
                fontSize = 12.sp,
                lineHeight = 19.sp,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(16.dp))

            if (visibleGroups.isEmpty()) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(theme.card)
                        .border(1.dp, theme.line, RoundedCornerShape(14.dp))
                        .padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        Modifier.size(36.dp).clip(RoundedCornerShape(999.dp)).background(palette.subtle),
                        contentAlignment = Alignment.Center,
                    ) {
                        PageIcon("messages-square", theme.muted, Modifier.size(19.dp))
                    }
                    Column(Modifier.weight(1f)) {
                        Text(copy.groupLabel, color = theme.text, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text(copy.groupMissing, color = theme.muted, fontSize = 13.sp, modifier = Modifier.padding(top = 2.dp))
                    }
                }
            } else {
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val columns = if (maxWidth >= 600.dp && visibleGroups.size > 1) 2 else 1
                    val rows = visibleGroups.chunked(columns)
                    Column(
                        Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        rows.forEach { rowItems ->
                            Row(
                                Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                rowItems.forEach { group ->
                                    CommunityGroupCard(
                                        group = group,
                                        otherAvailableGroup = firstAvailableGroup?.takeIf { it.id != group.id },
                                        copy = copy,
                                        theme = theme,
                                        palette = palette,
                                        modifier = Modifier.weight(1f).fillMaxHeight(),
                                        onJoin = { handleJoin(group) },
                                        onCopy = { copyGroupNumber(group, showToast = true) },
                                    )
                                }
                                if (columns == 2 && rowItems.size == 1) {
                                    Spacer(Modifier.weight(1f))
                                }
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))
            Text(
                snapshot.footerHint.ifBlank { SupportConfig.defaultCommunityFooterHint },
                color = theme.muted,
                fontSize = 11.5.sp,
                lineHeight = 17.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp),
            )
        }
    }

    val dlgGroup = fallbackDialogGroup
    if (dlgGroup != null) {
        val plan = remember(dlgGroup) { SupportLinks.resolveJoinPlan(dlgGroup) }
        Dialog(onDismissRequest = { fallbackDialogGroup = null }) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(TyPanelDims.DialogRadius.dp))
                    .background(theme.surface)
                    .border(1.dp, theme.line, RoundedCornerShape(TyPanelDims.DialogRadius.dp))
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    "未检测到 QQ 或跳转失败",
                    color = theme.text,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    "已自动为您复制「${dlgGroup.name}」群号 ${plan.normalizedNumber}。您也可以使用浏览器打开加群页面，或在 QQ 中直接搜索群号加入。",
                    color = theme.muted,
                    fontSize = 13.sp,
                    lineHeight = 19.sp,
                )
                if (plan.browserUrl != null) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 44.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(theme.accent.copy(alpha = if (palette.light) 0.14f else 0.20f))
                            .border(1.dp, theme.accent.copy(alpha = 0.42f), RoundedCornerShape(12.dp))
                            .clickable {
                                val browserOk = openUrlInBrowser(context, plan.browserUrl)
                                if (!browserOk) {
                                    copyGroupNumber(dlgGroup, showToast = false)
                                    toast(context, copy.joinFallback)
                                }
                                fallbackDialogGroup = null
                            }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "使用浏览器打开",
                            color = theme.accent,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        Modifier
                            .weight(1f)
                            .heightIn(min = 42.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(theme.card)
                            .border(1.dp, theme.line, RoundedCornerShape(12.dp))
                            .clickable {
                                copyGroupNumber(dlgGroup, showToast = true)
                                fallbackDialogGroup = null
                            }
                            .padding(horizontal = 10.dp, vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(copy.copyGroup, color = theme.text, fontSize = 13.5.sp, fontWeight = FontWeight.Medium, maxLines = 1)
                    }
                    Box(
                        Modifier
                            .weight(1f)
                            .heightIn(min = 42.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.subtle)
                            .clickable { fallbackDialogGroup = null }
                            .padding(horizontal = 10.dp, vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("关闭", color = theme.muted, fontSize = 13.5.sp, maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun CommunityGroupCard(
    group: CommunityGroupInfo,
    otherAvailableGroup: CommunityGroupInfo?,
    copy: SupportCopy,
    theme: TyPanelTheme,
    palette: InterfacePalette,
    modifier: Modifier = Modifier,
    onJoin: () -> Unit,
    onCopy: () -> Unit,
) {
    val isRecommended = group.status == CommunityGroupStatus.RECOMMENDED
    val isNearlyFull = group.status == CommunityGroupStatus.NEARLY_FULL
    val isFull = group.status == CommunityGroupStatus.FULL
    val normalizedNumber = remember(group.groupNumber) { SupportLinks.normalizeGroupId(group.groupNumber) }
    val joinEnabled = normalizedNumber.isNotEmpty() && !isFull

    val cardBg = when {
        isRecommended -> lerp(theme.card, theme.accent, if (palette.light) 0.06f else 0.11f)
        isFull -> theme.card.copy(alpha = (theme.card.alpha * 0.88f).coerceIn(0.05f, 1f))
        else -> theme.card
    }
    val cardBorderColor = when {
        isRecommended -> theme.accent.copy(alpha = if (palette.light) 0.36f else 0.42f)
        else -> theme.line
    }
    val badgeBg = when {
        isRecommended -> theme.accent.copy(alpha = if (palette.light) 0.12f else 0.18f)
        isNearlyFull -> palette.sleepError.copy(alpha = if (palette.light) 0.10f else 0.15f)
        else -> palette.subtle
    }
    val badgeBorder = when {
        isRecommended -> theme.accent.copy(alpha = 0.28f)
        isNearlyFull -> palette.sleepError.copy(alpha = 0.24f)
        else -> theme.line
    }
    val badgeTextColor = when {
        isRecommended -> theme.accent
        isNearlyFull -> lerp(palette.sleepError, theme.text, 0.28f)
        else -> theme.muted
    }

    Column(
        modifier = modifier
            .testTag("community-group-card-${group.id}")
            .clip(RoundedCornerShape(14.dp))
            .background(cardBg)
            .border(if (isRecommended) 1.2.dp else 1.dp, cardBorderColor, RoundedCornerShape(14.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(if (isRecommended) theme.accent.copy(alpha = 0.12f) else palette.subtle),
                contentAlignment = Alignment.Center,
            ) {
                PageIcon("messages-square", if (isRecommended) theme.accent else theme.text, Modifier.size(18.dp))
            }
            Column(Modifier.weight(1f)) {
                Text(
                    group.name,
                    color = if (isFull) theme.muted else theme.text,
                    fontSize = 14.5.sp,
                    lineHeight = 20.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    "群号：$normalizedNumber",
                    color = if (isFull) theme.muted else theme.accent,
                    fontSize = 12.5.sp,
                    lineHeight = 17.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 1.dp),
                )
            }
            Box(
                Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(badgeBg)
                    .border(0.8.dp, badgeBorder, RoundedCornerShape(999.dp))
                    .padding(horizontal = 9.dp, vertical = 3.dp),
            ) {
                Text(
                    group.status.label,
                    color = badgeTextColor,
                    fontSize = 11.sp,
                    lineHeight = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                )
            }
        }

        if (group.description.isNotBlank()) {
            Text(
                group.description,
                color = theme.muted,
                fontSize = 12.sp,
                lineHeight = 17.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }

        if (isFull) {
            Text(
                if (otherAvailableGroup != null) {
                    "该群已满员，推荐加入「${otherAvailableGroup.name}」"
                } else {
                    "当前交流群已满员，请选择其他可用交流群或先复制群号"
                },
                color = theme.muted,
                fontSize = 11.5.sp,
                lineHeight = 16.sp,
            )
        }

        Spacer(Modifier.weight(1f, fill = false))

        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val joinBg = if (joinEnabled) {
                theme.accent.copy(alpha = if (isRecommended) 0.18f else 0.13f)
            } else {
                palette.subtle
            }
            val joinBorder = if (joinEnabled) {
                theme.accent.copy(alpha = if (isRecommended) 0.50f else 0.36f)
            } else {
                theme.line
            }
            Box(
                Modifier
                    .weight(1.25f)
                    .heightIn(min = 42.dp)
                    .testTag("community-join-${group.id}")
                    .clip(RoundedCornerShape(11.dp))
                    .background(joinBg)
                    .border(1.dp, joinBorder, RoundedCornerShape(11.dp))
                    .clickable(enabled = joinEnabled) { onJoin() }
                    .padding(horizontal = 10.dp, vertical = 9.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (isFull) "已满员" else copy.joinGroup,
                    color = if (joinEnabled) theme.accent else theme.muted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = 42.dp)
                    .testTag("community-copy-${group.id}")
                    .clip(RoundedCornerShape(11.dp))
                    .background(theme.card)
                    .border(1.dp, theme.line, RoundedCornerShape(11.dp))
                    .clickable(enabled = normalizedNumber.isNotEmpty()) { onCopy() }
                    .padding(horizontal = 10.dp, vertical = 9.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    copy.copyGroup,
                    color = if (normalizedNumber.isNotEmpty()) theme.text else theme.muted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

private fun isQqAppInstalled(context: Context): Boolean {
    val pm = context.packageManager
    val qqPackages = listOf("com.tencent.mobileqq", "com.tencent.tim")
    return qqPackages.any { pkg ->
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkg, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }
}

/** 先走完整加群链接，再走 QQ 群资料卡协议；失败时返回 false，由调用方触发浏览器/复制兜底。 */
internal fun openQqGroup(context: Context, group: CommunityGroupInfo): Boolean {
    val plan = SupportLinks.resolveJoinPlan(group)
    if (plan.inviteUrl.isNotBlank()) {
        try {
            context.startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse(plan.inviteUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            return true
        } catch (_: Exception) {}
    }
    val uri = plan.qqProtocolUri ?: return false
    return try {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (_: Exception) {
        false
    }
}

internal fun openUrlInBrowser(context: Context, url: String): Boolean {
    val trimmed = url.trim()
    if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) return false
    return try {
        context.startActivity(
            Intent(Intent.ACTION_VIEW, Uri.parse(trimmed))
                .addCategory(Intent.CATEGORY_BROWSABLE)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        true
    } catch (_: Exception) {
        false
    }
}

/** 原始像素解码（不随密度缩放），保证扫得出来。 */
private fun decodeQr(context: Context, res: Int): Bitmap? = try {
    BitmapFactory.decodeResource(context.resources, res, BitmapFactory.Options().apply { inScaled = false })
} catch (_: Exception) { null }

/** Android 10+（旧版本需已授权）经 MediaStore 写入 Pictures/听屿。 */
private fun writeQrToMediaStore(context: Context, res: Int, fileName: String): Boolean {
    val bitmap = decodeQr(context, res) ?: return false
    val resolver = context.contentResolver
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "$fileName.png")
        put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        if (Build.VERSION.SDK_INT >= 29) {
            put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/听屿")
            put(MediaStore.Images.Media.IS_PENDING, 1)
        }
    }
    val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return false
    return try {
        val out = resolver.openOutputStream(uri) ?: return false
        out.use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        if (Build.VERSION.SDK_INT >= 29) {
            val done = ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }
            resolver.update(uri, done, null, null)
        } else {
            MediaScannerConnection.scanFile(context, arrayOf(uri.toString()), arrayOf("image/png"), null)
        }
        true
    } catch (_: Exception) {
        try { resolver.delete(uri, null, null) } catch (_: Exception) {}
        false
    }
}

/** Android 9 及以下未授权时的兜底：写入应用专属目录，不弹权限、不丢图。 */
private fun writeQrToAppDir(context: Context, res: Int, fileName: String): Boolean {
    val bitmap = decodeQr(context, res) ?: return false
    val base = context.getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: return false
    return try {
        val dir = File(base, "听屿").apply { mkdirs() }
        File(dir, "$fileName.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        true
    } catch (_: Exception) { false }
}

private fun toast(context: Context, message: String) {
    Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
}
