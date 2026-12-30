package io.github.huleixin.tingyu.update

import android.app.Activity
import android.graphics.drawable.BitmapDrawable
import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.toBitmap
import io.github.huleixin.tingyu.R
import io.github.huleixin.tingyu.chrome.LocalInterfacePalette

// android/app/src/main/java/io/github/huleixin/tingyu/update/UpdateDialog.kt
// 听屿原生软件更新弹窗、强制更新拦截门（UpdateGate）及真实历史版本更新日志弹窗。

internal data class UpdateDialogColors(
    val scrim: Color,
    val dialogBg: Color,
    val cardBg: Color,
    val border: Color,
    val ink: Color,
    val muted: Color,
    val primaryBtnBg: Color,
    val primaryBtnText: Color,
    val secondaryBtnBg: Color,
    val secondaryBtnText: Color,
    val badgeForceBg: Color,
    val badgeForceText: Color,
    val badgeNormalBg: Color,
    val badgeNormalText: Color,
    val errorBg: Color,
    val errorText: Color,
)

@Composable
internal fun rememberUpdateDialogColors(): UpdateDialogColors {
    val palette = LocalInterfacePalette.current
    return remember(palette) {
        val colors = palette.ordinary
        UpdateDialogColors(
            scrim = palette.scrim,
            dialogBg = palette.sheet,
            cardBg = palette.card,
            border = colors.divider,
            ink = palette.ink,
            muted = palette.muted,
            primaryBtnBg = palette.button,
            primaryBtnText = palette.onAccent,
            secondaryBtnBg = colors.selection,
            secondaryBtnText = colors.selectionInk,
            badgeForceBg = colors.warning.surface,
            badgeForceText = colors.warning.ink,
            badgeNormalBg = colors.info.surface,
            badgeNormalText = colors.info.ink,
            errorBg = colors.error.surface,
            errorText = colors.error.ink,
        )
    }
}

@Composable
private fun rememberTingyuLogoBitmap(): ImageBitmap? {
    val context = LocalContext.current
    return remember(context) {
        runCatching {
            val drawable = ContextCompat.getDrawable(context, R.mipmap.ic_launcher_round)
                ?: ContextCompat.getDrawable(context, R.mipmap.ic_launcher)
            (drawable as? BitmapDrawable)?.bitmap?.asImageBitmap()
                ?: drawable?.toBitmap(192, 192)?.asImageBitmap()
        }.getOrNull()
    }
}

@Composable
fun UpdateOverlayHost(
    manager: UpdateManager,
    activity: Activity?,
    safeTopDp: Float,
    safeBottomDp: Float,
    modifier: Modifier = Modifier,
) {
    val uiState by manager.state.collectAsState()
    val manifest = uiState.decision.manifest
    val shouldShowUpdate = manifest != null && (uiState.isForceUpdateActive || uiState.dialogVisible)

    if (shouldShowUpdate && manifest != null) {
        // Never hash an installed APK on the Compose thread. Remember is keyed by signed target,
        // not by a mutable progress value; stale coroutine results cannot cross release changes.
        var eligibleDelta by remember(manifest.channel,manifest.releaseId,manifest.sha256,manifest.policyRevision,
            manifest.deltaPackages.map { Triple(it.baseSha256,it.patchSha256,it.patchSizeBytes) }) { mutableStateOf<ApkDelta?>(null) }
        val phase=uiState.download.phase
        LaunchedEffect(manifest,phase) {
            if (phase==DownloadPhase.IDLE || phase==DownloadPhase.FAILED || phase==DownloadPhase.AWAITING_CELLULAR_CONFIRM) {
                eligibleDelta=null
                eligibleDelta=manager.previewDelta(manifest)
            }
        }
        BackHandler(enabled = true) {
            if (!uiState.isForceUpdateActive) {
                manager.dismissOptionalDialog()
            }
        }
        UpdateDialogSurface(
            state = uiState,
            manifest = manifest,
            safeTopDp = safeTopDp,
            safeBottomDp = safeBottomDp,
            onPrimaryAction = {
                when (uiState.download.phase) {
                    DownloadPhase.READY_TO_INSTALL -> manager.launchInstall(activity)
                    DownloadPhase.AWAITING_INSTALL_PERMISSION -> {
                        if (activity != null && !ApkInstaller.canRequestPackageInstalls(activity)) {
                            ApkInstaller.openInstallPermissionSettings(activity)
                        } else {
                            manager.launchInstall(activity)
                        }
                    }
                    DownloadPhase.AWAITING_CELLULAR_CONFIRM -> manager.startOrResumeDownload(activity, userConfirmedCellular = true)
                    DownloadPhase.DOWNLOADING, DownloadPhase.VERIFYING -> Unit
                    DownloadPhase.IDLE, DownloadPhase.FAILED -> manager.startOrResumeDownload(activity)
                }
            },
            onCancelDownload = { manager.cancelDownload() },
            onDismissOptional = { manager.dismissOptionalDialog() },
            onSwitchMirrorRetry = { manager.switchToNextMirrorAndRetry(activity,eligibleDelta) },
            onSelectMirror = { manager.selectDownloadMirror(it) },
            onRecheck = { manager.checkNowManual() },
            onManualBrowserDownload = { manager.openManualDownloadFallback() },
            onExitApp = { activity?.finishAffinity() },
            eligibleDelta = eligibleDelta,
            modifier = modifier,
        )
        return
    }

    if (uiState.historyVisible) {
        BackHandler(enabled = true) {
            manager.dismissReleaseHistoryDialog()
        }
        UpdateHistoryDialogSurface(
            state = uiState,
            safeTopDp = safeTopDp,
            safeBottomDp = safeBottomDp,
            onClose = { manager.dismissReleaseHistoryDialog() },
            modifier = modifier,
        )
        return
    }

    if (uiState.betaActivation.visible) {
        BackHandler(enabled = true) {
            manager.dismissBetaActivationDialog()
        }
        BetaActivationDialogSurface(
            activation = uiState.betaActivation,
            safeTopDp = safeTopDp,
            safeBottomDp = safeBottomDp,
            onVerify = { manager.redeemBetaInvite(it) },
            onClose = { manager.dismissBetaActivationDialog() },
            modifier = modifier,
        )
    }
}

@Composable
internal fun UpdateDialogSurface(
    state: UpdateUiState,
    manifest: UpdateManifest,
    safeTopDp: Float,
    safeBottomDp: Float,
    onPrimaryAction: () -> Unit,
    onCancelDownload: () -> Unit,
    onDismissOptional: () -> Unit,
    onSwitchMirrorRetry: () -> Unit,
    onSelectMirror: (String) -> Unit,
    onRecheck: () -> Unit,
    onManualBrowserDownload: () -> Unit,
    onExitApp: () -> Unit,
    modifier: Modifier = Modifier,
    eligibleDelta: ApkDelta? = null,
) {
    val colors = rememberUpdateDialogColors()
    val isForce = state.isForceUpdateActive
    val dl = state.download
    val appLogoBitmap = rememberTingyuLogoBitmap()
    val candidate = UpdateDownloadPresentation.activeCandidate(manifest,state.currentVersionCode,dl,eligibleDelta)

    val noteParagraphs = remember(manifest.releaseNotes) {
        manifest.releaseNotes
            .lines()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .ifEmpty { listOf("优化产品体验与稳定性，修复已知问题。") }
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .background(colors.scrim)
            .pointerInput(isForce) {
                awaitPointerEventScope {
                    while (true) {
                        awaitPointerEvent()
                    }
                }
            }
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {
                    if (!isForce && dl.phase != DownloadPhase.DOWNLOADING && dl.phase != DownloadPhase.VERIFYING) {
                        onDismissOptional()
                    }
                },
            )
            .padding(
                start = 20.dp,
                end = 20.dp,
                top = (safeTopDp + 8f).dp,
                bottom = (safeBottomDp + 8f).dp,
            ),
        contentAlignment = Alignment.Center,
    ) {
        val compactHeight = maxHeight < 460.dp
        val adaptiveHeader = maxWidth < 330.dp || LocalDensity.current.fontScale > 1.2f
        val dialogShape = RoundedCornerShape(if (compactHeight) 20.dp else 24.dp)
        Column(
            modifier = Modifier
                .widthIn(max = if (compactHeight) 520.dp else 420.dp)
                .fillMaxWidth()
                .heightIn(max = 720.dp)
                .shadow(22.dp, dialogShape, clip = false)
                .clip(dialogShape)
                .background(colors.dialogBg)
                .border(0.8.dp, colors.border.copy(alpha = 0.7f), dialogShape)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                )
                .padding(horizontal = 20.dp, vertical = if (compactHeight) 12.dp else 20.dp),
        ) {
            // Keep the existing single-row header on normal screens. On narrow screens or large
            // fonts put the badge next to the logo above the metadata instead of truncating version text.
            val logoSize = if (compactHeight || adaptiveHeader) 36.dp else 44.dp
            val logo: @Composable () -> Unit = {
                if (appLogoBitmap != null) {
                    Image(appLogoBitmap, contentDescription = "听屿 Logo",
                        modifier = Modifier.size(logoSize).clip(RoundedCornerShape(12.dp)))
                } else {
                    Box(Modifier.size(logoSize).clip(RoundedCornerShape(12.dp)).background(colors.primaryBtnBg),
                        contentAlignment = Alignment.Center) {
                        Text("听屿",color=colors.primaryBtnText,fontSize=14.sp,fontWeight=FontWeight.Bold)
                    }
                }
            }
            val badge: @Composable () -> Unit = {
                Box(Modifier.clip(RoundedCornerShape(999.dp)).background(if(isForce) colors.badgeForceBg else colors.badgeNormalBg)
                    .padding(horizontal=10.dp,vertical=4.dp)) {
                    Text(if(isForce) "强制更新" else "版本更新",color=if(isForce) colors.badgeForceText else colors.badgeNormalText,
                        fontSize=11.sp,fontWeight=FontWeight.SemiBold)
                }
            }
            val versionText: @Composable (Modifier) -> Unit = { mod ->
                Column(mod,verticalArrangement=Arrangement.spacedBy(2.dp)) {
                    Text("发现新版本 v${manifest.latestVersionName}",color=colors.ink,
                        fontSize=if(compactHeight) 16.sp else 18.sp,lineHeight=24.sp,fontWeight=FontWeight.Bold,
                        maxLines=if(adaptiveHeader) Int.MAX_VALUE else 1,overflow=if(adaptiveHeader) TextOverflow.Clip else TextOverflow.Ellipsis)
                    Text("当前 v${state.currentVersionName}",color=colors.muted,fontSize=12.sp,lineHeight=16.sp)
                    UpdateDownloadPresentation.sizeLabel(manifest,dl,candidate)?.let { size ->
                        Text(size,color=colors.muted,fontSize=12.sp,lineHeight=16.sp)
                    }
                }
            }
            if (adaptiveHeader) {
                Column(verticalArrangement=Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically) {
                        logo(); badge()
                    }
                    versionText(Modifier.fillMaxWidth())
                }
            } else {
                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                    logo(); versionText(Modifier.weight(1f)); badge()
                }
            }

            Spacer(Modifier.height(if (compactHeight) 8.dp else 14.dp))

            // 2. 柔和无外框更新公告阅读区（独立自然滚动，行距 22sp、段距清晰）
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .heightIn(min = if (compactHeight) 36.dp else 76.dp, max = 300.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(colors.cardBg)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = if (compactHeight) 10.dp else 14.dp),
                verticalArrangement = Arrangement.spacedBy(if (compactHeight) 4.dp else 8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "更新内容",
                        color = colors.ink,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (manifest.publishedAt.length >= 10) {
                        Text(
                            text = manifest.publishedAt.take(10),
                            color = colors.muted,
                            fontSize = 11.5.sp,
                        )
                    }
                }
                val richDoc = manifest.richNotes
                if (richDoc != null && richDoc.blocks.isNotEmpty()) {
                    AnnouncementRichTextView(
                        doc = richDoc,
                        textColor = colors.ink.copy(alpha = 0.92f),
                        mutedColor = colors.muted,
                        accentColor = colors.primaryBtnBg,
                        surfaceSubtle = colors.cardBg,
                        dividerColor = colors.border,
                    )
                } else {
                    noteParagraphs.forEach { line ->
                        Text(
                            text = line,
                            color = colors.ink.copy(alpha = 0.92f),
                            fontSize = 14.sp,
                            lineHeight = 22.sp,
                        )
                    }
                }
            }

            val actualMirrors = UpdateDownloadPresentation.mirrors(manifest,dl,candidate)
            if (actualMirrors.size > 1) {
                Spacer(Modifier.height(if (compactHeight) 8.dp else 12.dp))
                UpdateNodeSelector(actualMirrors,state.selectedMirrorId,colors,compactHeight,
                    dl.phase != DownloadPhase.DOWNLOADING && dl.phase != DownloadPhase.VERIFYING,
                    onSelectMirror)
            }

            // 4. 实时下载进度条 / 校验状态 / 异常提示（紧贴主按钮上方固定可见）
            if (dl.phase != DownloadPhase.IDLE || !dl.errorMessage.isNullOrBlank()) {
                Spacer(Modifier.height(if (compactHeight) 8.dp else 12.dp))
                UpdateDownloadStatusBlock(dl = dl, colors = colors)
            }

            Spacer(Modifier.height(if (compactHeight) 8.dp else 14.dp))

            // 6. 固定可见底部主次操作栏
            val btnHeight = if (compactHeight) 40.dp else 46.dp
            val isBusyDownloading = dl.phase == DownloadPhase.DOWNLOADING || dl.phase == DownloadPhase.VERIFYING
            val primaryLabel = when (dl.phase) {
                DownloadPhase.IDLE -> "立即更新"
                DownloadPhase.AWAITING_CELLULAR_CONFIRM -> "继续下载（移动网络）"
                DownloadPhase.DOWNLOADING -> {
                    val pct = dl.progressFraction?.let { "${(it * 100).toInt()}%" } ?: "下载中"
                    if (dl.isDelta) "正在下载增量包 $pct" else "正在下载 $pct"
                }
                DownloadPhase.VERIFYING -> if (dl.isDelta) "正在合成安装包…" else "校验安装包签名中…"
                DownloadPhase.READY_TO_INSTALL -> "立即安装"
                DownloadPhase.AWAITING_INSTALL_PERMISSION -> "授权安装权限"
                DownloadPhase.FAILED -> "重试下载"
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // 普通更新且未在下载中时：左侧并排提供“稍后”按钮
                if (!isForce && dl.phase != DownloadPhase.DOWNLOADING && dl.phase != DownloadPhase.VERIFYING) {
                    Box(
                        modifier = Modifier
                            .weight(0.36f)
                            .height(btnHeight)
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.secondaryBtnBg)
                            .clickable(role = Role.Button, onClick = onDismissOptional)
                            .padding(horizontal = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "稍后",
                            color = colors.secondaryBtnText,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .weight(if (!isForce && dl.phase != DownloadPhase.DOWNLOADING && dl.phase != DownloadPhase.VERIFYING) 0.64f else 1f)
                        .height(btnHeight)
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.primaryBtnBg.copy(alpha = if (isBusyDownloading) 0.85f else 1f))
                        .clickable(enabled = !isBusyDownloading, role = Role.Button, onClick = onPrimaryAction)
                        .padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (isBusyDownloading || state.checkPhase == CheckPhase.CHECKING) {
                            val btnFrac = if (dl.phase == DownloadPhase.DOWNLOADING) dl.progressFraction else null
                            if (btnFrac != null) {
                                CircularProgressIndicator(
                                    progress = { btnFrac },
                                    modifier = Modifier.size(17.dp),
                                    color = colors.primaryBtnText,
                                    strokeWidth = 2.dp,
                                )
                            } else {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(17.dp),
                                    color = colors.primaryBtnText,
                                    strokeWidth = 2.dp,
                                )
                            }
                        }
                        Text(
                            text = primaryLabel,
                            color = colors.primaryBtnText,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                        )
                    }
                }

                if (dl.phase == DownloadPhase.DOWNLOADING) {
                    Box(
                        modifier = Modifier
                            .height(btnHeight)
                            .clip(RoundedCornerShape(14.dp))
                            .background(colors.secondaryBtnBg)
                            .clickable(role = Role.Button, onClick = onCancelDownload)
                            .padding(horizontal = 14.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "取消",
                            color = colors.secondaryBtnText,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }

            // 7. 辅助恢复操作（强制更新下保留重查/浏览器兜底/退出，下载失败时额外显示切源；隐藏“稍后”）
            if (isForce) {
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (dl.phase == DownloadPhase.FAILED && actualMirrors.size > 1) {
                        UpdateCompactAction("切换备用节点", colors.secondaryBtnText, onSwitchMirrorRetry)
                    }
                    UpdateCompactAction(
                        text = if (state.checkPhase == CheckPhase.CHECKING) "检查中…" else "重新检查更新",
                        color = colors.muted,
                        onClick = onRecheck,
                    )
                    UpdateCompactAction("浏览器手动下载", colors.muted, onManualBrowserDownload)
                    UpdateCompactAction("退出应用", colors.muted, onExitApp)
                }
            } else if (dl.phase == DownloadPhase.FAILED) {
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (actualMirrors.size > 1) {
                        UpdateCompactAction("切换备用节点", colors.secondaryBtnText, onSwitchMirrorRetry)
                    }
                    UpdateCompactAction("浏览器手动下载", colors.muted, onManualBrowserDownload)
                }
            }
        }
    }
}

/**
 * 听屿专属「版本更新日志」原生弹窗：只展示听屿自身真实已发布版本记录，绝不混入任何上游 Folia 更新内容。
 */
@Composable
internal fun UpdateNodeSelector(mirrors: List<DownloadMirror>, selectedId: String, colors: UpdateDialogColors,
                                compactHeight: Boolean, enabled: Boolean, onSelect: (String)->Unit) {
    val selection=UpdateDownloadPresentation.ordered(mirrors,selectedId).firstOrNull()?.id
    val textMeasurer=rememberTextMeasurer()
    val density=LocalDensity.current
    val style=TextStyle(fontSize=12.sp,fontWeight=FontWeight.SemiBold)
    Column(verticalArrangement=Arrangement.spacedBy(if(compactHeight) 4.dp else 6.dp)) {
        Text("下载节点",color=colors.muted,fontSize=12.sp,fontWeight=FontWeight.Medium)
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val labels=mirrors.map(UpdateDownloadPresentation::shortLabel)
            val widest=with(density){ labels.maxOf { textMeasurer.measure(it,style=style).size.width }.toDp() }+16.dp
            val columns=(1..minOf(3,mirrors.size)).lastOrNull { n -> (widest*n + 8.dp*(n-1)) <= maxWidth } ?: 1
            val shape=RoundedCornerShape(10.dp)
            Column(verticalArrangement=Arrangement.spacedBy(6.dp)) {
                mirrors.chunked(columns).forEach { row ->
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        row.forEach { mirror ->
                            val selected=selection==mirror.id
                            Box(Modifier.weight(1f).heightIn(min=if(compactHeight) 32.dp else 42.dp).clip(shape)
                                .background(if(selected) colors.secondaryBtnBg else colors.cardBg)
                                .border(0.8.dp,if(selected) colors.secondaryBtnText.copy(alpha=.42f) else colors.border.copy(alpha=.65f),shape)
                                .semantics { this.selected=selected }
                                .clickable(enabled=enabled,role=Role.RadioButton){onSelect(mirror.id)}
                                .padding(horizontal=8.dp,vertical=6.dp),contentAlignment=Alignment.Center) {
                                Text(UpdateDownloadPresentation.shortLabel(mirror),color=if(selected) colors.secondaryBtnText else colors.muted,
                                    fontSize=12.sp,fontWeight=if(selected) FontWeight.SemiBold else FontWeight.Normal,textAlign=TextAlign.Center)
                            }
                        }
                        repeat(columns-row.size){Spacer(Modifier.weight(1f))}
                    }
                }
            }
        }
    }
}

@Composable
internal fun UpdateHistoryDialogSurface(
    state: UpdateUiState,
    safeTopDp: Float,
    safeBottomDp: Float,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = rememberUpdateDialogColors()
    val appLogoBitmap = rememberTingyuLogoBitmap()

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.scrim)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClose,
            )
            .padding(
                start = 20.dp,
                end = 20.dp,
                top = (safeTopDp + 16f).dp,
                bottom = (safeBottomDp + 16f).dp,
            ),
        contentAlignment = Alignment.Center,
    ) {
        val dialogShape = RoundedCornerShape(24.dp)
        Column(
            modifier = Modifier
                .widthIn(max = 430.dp)
                .fillMaxWidth()
                .heightIn(max = 680.dp)
                .shadow(22.dp, dialogShape, clip = false)
                .clip(dialogShape)
                .background(colors.dialogBg)
                .border(0.8.dp, colors.border.copy(alpha = 0.7f), dialogShape)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                )
                .padding(20.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (appLogoBitmap != null) {
                    Image(
                        bitmap = appLogoBitmap,
                        contentDescription = "听屿 Logo",
                        modifier = Modifier
                            .size(40.dp)
                            .clip(RoundedCornerShape(11.dp)),
                    )
                }
                Column(Modifier.weight(1f)) {
                    val channelLabel = when (state.channel) {
                        "private_beta" -> "私有内测通道 (private_beta)"
                        "testing" -> "公开测试通道 (testing)"
                        else -> "正式稳定通道 (stable)"
                    }
                    Text(
                        text = "版本更新日志",
                        color = colors.ink,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = "当前查看：$channelLabel · 本机 v${state.currentVersionName} (${state.currentVersionCode})",
                        color = colors.muted,
                        fontSize = 12.sp,
                    )
                }
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(colors.cardBg)
                        .clickable(role = Role.Button, onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("✕", color = colors.muted, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }

            Spacer(Modifier.height(14.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .heightIn(min = 120.dp, max = 440.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (state.historyLoading) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(120.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                color = colors.primaryBtnBg,
                                strokeWidth = 2.dp,
                            )
                            Text("正在读取听屿历史更新记录…", color = colors.muted, fontSize = 13.sp)
                        }
                    }
                } else if (state.historyEntries.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(colors.cardBg)
                            .padding(horizontal = 16.dp, vertical = 28.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "暂无更新记录",
                            color = colors.muted,
                            fontSize = 14.sp,
                        )
                    }
                } else {
                    state.historyEntries.forEach { entry ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(colors.cardBg)
                                .padding(15.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "v${entry.versionName}",
                                    color = colors.ink,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                                val rightMeta = buildList {
                                    if (entry.isCurrentInstalled) add("当前版本")
                                    if (entry.publishedAt.isNotBlank()) add(entry.publishedAt)
                                }.joinToString(" · ")
                                if (rightMeta.isNotBlank()) {
                                    Text(rightMeta, color = colors.muted, fontSize = 11.5.sp)
                                }
                            }
                            val histRich = entry.richNotes
                            if (histRich != null && histRich.blocks.isNotEmpty()) {
                                AnnouncementRichTextView(
                                    doc = histRich,
                                    textColor = colors.ink.copy(alpha = 0.92f),
                                    mutedColor = colors.muted,
                                    accentColor = colors.primaryBtnBg,
                                    surfaceSubtle = colors.cardBg,
                                    dividerColor = colors.border,
                                )
                            } else {
                                entry.releaseNotes
                                    .lines()
                                    .map { it.trim() }
                                    .filter { it.isNotEmpty() }
                                    .forEach { line ->
                                        Text(
                                            text = line,
                                            color = colors.ink.copy(alpha = 0.92f),
                                            fontSize = 13.5.sp,
                                            lineHeight = 21.sp,
                                        )
                                    }
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(14.dp))

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(44.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(colors.secondaryBtnBg)
                    .clickable(role = Role.Button, onClick = onClose),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "关闭",
                    color = colors.secondaryBtnText,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
private fun UpdateDownloadStatusBlock(
    dl: DownloadSnapshot,
    colors: UpdateDialogColors,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (dl.phase == DownloadPhase.FAILED) colors.errorBg else colors.cardBg)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        when (dl.phase) {
            DownloadPhase.DOWNLOADING, DownloadPhase.VERIFYING -> {
                val fraction = dl.progressFraction
                if (fraction != null) {
                    LinearProgressIndicator(
                        progress = { fraction },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(999.dp)),
                        color = colors.primaryBtnBg,
                        trackColor = colors.border,
                    )
                } else {
                    LinearProgressIndicator(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(999.dp)),
                        color = colors.primaryBtnBg,
                        trackColor = colors.border,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    val sizeInfo = if (dl.totalBytes > 0L) {
                        "${UpdateManager.formatSizeMb(dl.downloadedBytes)} / ${UpdateManager.formatSizeMb(dl.totalBytes)}"
                    } else {
                        "已下载 ${UpdateManager.formatSizeMb(dl.downloadedBytes)}"
                    }
                    Text(sizeInfo, color = colors.muted, fontSize = 12.sp)
                    val rightInfo = if (dl.phase == DownloadPhase.VERIFYING) {
                        if (dl.isDelta) "合成安装包…" else "校验签名中…"
                    } else {
                        val pctText = fraction?.let { "${(it * 100).toInt()}% · " }.orEmpty()
                        val speedText = formatSpeed(dl.speedBytesPerSec)
                        "$pctText$speedText"
                    }
                    Text(rightInfo, color = colors.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }
            DownloadPhase.READY_TO_INSTALL -> {
                Text(
                    text = "安装包已准备就绪，点击「立即安装」完成覆盖升级。",
                    color = colors.ink,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            DownloadPhase.AWAITING_INSTALL_PERMISSION,
            DownloadPhase.AWAITING_CELLULAR_CONFIRM,
            DownloadPhase.FAILED,
            DownloadPhase.IDLE -> {
                if (!dl.errorMessage.isNullOrBlank()) {
                    Text(
                        text = dl.errorMessage,
                        color = if (dl.phase == DownloadPhase.FAILED) colors.errorText else colors.ink,
                        fontSize = 12.sp,
                        lineHeight = 18.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun UpdateCompactAction(
    text: String,
    color: Color,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .heightIn(min = 38.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 3.dp, vertical = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            color = color,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
        )
    }
}

private fun formatSpeed(bytesPerSec: Long): String {
    if (bytesPerSec <= 0L) return "连接中…"
    return if (bytesPerSec >= 1024L * 1024L) {
        String.format("%.1f MB/s", bytesPerSec.toDouble() / (1024.0 * 1024.0))
    } else {
        String.format("%d KB/s", (bytesPerSec / 1024L).coerceAtLeast(1L))
    }
}

@Composable
internal fun BetaActivationDialogSurface(
    activation: BetaActivationUiState,
    safeTopDp: Float,
    safeBottomDp: Float,
    onVerify: (String) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = rememberUpdateDialogColors()
    val clipboard = LocalClipboardManager.current
    var inviteCode by remember { mutableStateOf("") }
    val verifying = activation.phase == BetaActivationPhase.VERIFYING
    val succeeded = activation.phase == BetaActivationPhase.SUCCESS

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.scrim)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = { if (!verifying) onClose() },
            )
            .padding(
                start = 20.dp,
                end = 20.dp,
                top = (safeTopDp + 16f).dp,
                bottom = (safeBottomDp + 16f).dp,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 400.dp)
                .fillMaxWidth()
                .shadow(22.dp, RoundedCornerShape(24.dp))
                .clip(RoundedCornerShape(24.dp))
                .background(colors.dialogBg)
                .border(1.dp, colors.border, RoundedCornerShape(24.dp))
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {},
                )
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "内测资格激活",
                color = colors.ink,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = "请输入或粘贴听屿开发者后台生成的一次性内测邀请码。兑换后将与当前设备安全绑定。",
                color = colors.muted,
                fontSize = 13.sp,
                lineHeight = 19.sp,
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(colors.cardBg)
                    .border(1.dp, colors.border, RoundedCornerShape(14.dp))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BasicTextField(
                    value = inviteCode,
                    onValueChange = { if (!verifying) inviteCode = it.uppercase() },
                    singleLine = true,
                    textStyle = TextStyle(
                        color = colors.ink,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    ),
                    cursorBrush = SolidColor(colors.primaryBtnBg),
                    modifier = Modifier.weight(1f),
                    decorationBox = { inner ->
                        if (inviteCode.isEmpty()) {
                            Text(
                                text = "TYB-XXXX-XXXX-XXXX",
                                color = colors.muted.copy(alpha = 0.65f),
                                fontSize = 14.sp,
                            )
                        }
                        inner()
                    },
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(colors.secondaryBtnBg)
                        .clickable(enabled = !verifying, role = Role.Button) {
                            val clipText = clipboard.getText()?.text?.trim().orEmpty()
                            if (clipText.isNotEmpty()) inviteCode = clipText.uppercase()
                        }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = "粘贴",
                        color = colors.secondaryBtnText,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            if (activation.statusMessage.isNotBlank()) {
                val msgBg = when (activation.phase) {
                    BetaActivationPhase.FAILED -> colors.errorBg
                    BetaActivationPhase.SUCCESS -> colors.badgeNormalBg
                    else -> colors.cardBg
                }
                val msgColor = when (activation.phase) {
                    BetaActivationPhase.FAILED -> colors.errorText
                    BetaActivationPhase.SUCCESS -> colors.badgeNormalText
                    else -> colors.ink
                }
                Text(
                    text = activation.statusMessage,
                    color = msgColor,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(msgBg)
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp)
                        .clip(RoundedCornerShape(13.dp))
                        .background(colors.secondaryBtnBg)
                        .clickable(enabled = !verifying, role = Role.Button, onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (succeeded) "完成" else "取消",
                        color = colors.secondaryBtnText,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                if (!succeeded) {
                    Box(
                        modifier = Modifier
                            .weight(1.4f)
                            .height(44.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .background(if (verifying || inviteCode.trim().length < 6) colors.primaryBtnBg.copy(alpha = 0.55f) else colors.primaryBtnBg)
                            .clickable(enabled = !verifying && inviteCode.trim().length >= 6, role = Role.Button) {
                                onVerify(inviteCode)
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (verifying) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), color = colors.primaryBtnText, strokeWidth = 2.dp)
                                Text("验证中…", color = colors.primaryBtnText, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            }
                        } else {
                            Text("验证并激活", color = colors.primaryBtnText, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}
