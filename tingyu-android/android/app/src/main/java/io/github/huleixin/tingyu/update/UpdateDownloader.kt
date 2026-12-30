package io.github.huleixin.tingyu.update

import android.content.Context
import io.github.huleixin.tingyu.BuildConfig
import java.util.UUID
import android.os.StatFs
import android.util.Base64
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.coroutines.coroutineContext

// android/app/src/main/java/io/github/huleixin/tingyu/update/UpdateDownloader.kt
// 原生 APK 下载器：应用专属目录存储、空间预检、HTTP Range 断点续传、真实速率采样与主备节点自动故障切换。

class UpdateDownloader(
    private val context: Context,
    private val httpClient: OkHttpClient = defaultDownloadHttpClient(),
) {
    private val downloadMutex = Mutex()
    fun updatesDirectory(): File = File(context.filesDir, "updates").apply { mkdirs() }

    fun targetApkFile(manifest: UpdateManifest): File =
        File(updatesDirectory(), "tingyu-${manifest.latestVersionCode}-${manifest.sha256.take(12)}.apk")

    fun partApkFile(manifest: UpdateManifest): File =
        File(updatesDirectory(), "tingyu-${manifest.latestVersionCode}-${manifest.sha256.take(12)}.apk.part")

    fun cleanObsoleteFiles(keepVersionCode: Long = -1L, keepShaPrefix: String = "") {
        val dir = updatesDirectory()
        val keepPrefix = if (keepVersionCode > 0 && keepShaPrefix.isNotEmpty()) {
            "tingyu-$keepVersionCode-$keepShaPrefix"
        } else ""
        dir.listFiles()?.forEach { file ->
            if (keepPrefix.isEmpty() || !file.name.startsWith(keepPrefix)) {
                runCatching { file.delete() }
            }
        }
    }

    sealed class DownloadResult {
        data class Success(val apkFile: File, val node: DownloadMirror, val usedDelta: Boolean = false) : DownloadResult()
        data class NodeFailure(val nodeId: String, val errorCode: String, val message: String)
        data class Failed(
            val errorCode: String,
            val errorMessage: String,
            val nodeFailures: List<NodeFailure> = emptyList(),
        ) : DownloadResult()
    }

    suspend fun downloadApk(
        manifest: UpdateManifest,
        preferredMirrorId: String = "",
        onProgress: (DownloadSnapshot) -> Unit,
    ): DownloadResult = downloadMutex.withLock { withContext(Dispatchers.IO) {
        val finalFile = targetApkFile(manifest)
        val partFile = partApkFile(manifest)

        if (finalFile.exists() && finalFile.length() == manifest.apkSizeBytes) {
            val sha = ApkVerifier.computeFileSha256(finalFile)
            if (sha.equals(manifest.sha256, ignoreCase = true)) {
                val mirror = manifest.downloadUrls.firstOrNull { it.id == preferredMirrorId }
                    ?: manifest.downloadUrls.first()
                return@withContext DownloadResult.Success(finalFile, mirror)
            } else {
                runCatching { finalFile.delete() }
            }
        }

        // A paused full download remains a full download. Otherwise try the signed, exact-base
        // delta once; missing library, invalid baseline, corrupt transport and low space fall back.
        if (!partFile.exists() && !File(partFile.parentFile, "${partFile.name}.enc").exists()) {
            var deltaProgressSeen = false
            val deltaResult = tryDelta(manifest, preferredMirrorId, finalFile) { snapshot ->
                deltaProgressSeen = true
                onProgress(snapshot)
            }
            if (deltaResult != null) return@withContext deltaResult
            if (deltaProgressSeen) onProgress(DownloadSnapshot(phase = DownloadPhase.DOWNLOADING,
                totalBytes = manifest.apkSizeBytes, isDelta = false))
        }

        // 检查可用存储空间（预留至少 32 MiB 安全余量）
        val existingBytes = if (partFile.exists()) partFile.length() else 0L
        val neededBytes = (manifest.apkSizeBytes - existingBytes).coerceAtLeast(0L) + 32L * 1024L * 1024L
        val availableBytes = runCatching { StatFs(updatesDirectory().absolutePath).availableBytes }.getOrDefault(Long.MAX_VALUE)
        if (availableBytes < neededBytes) {
            return@withContext DownloadResult.Failed(
                "insufficient_storage",
                "手机剩余存储空间不足（至少需要 ${(neededBytes / (1024 * 1024))} MB 可用空间）。",
            )
        }

        val orderedMirrors = buildOrderedMirrors(manifest.downloadUrls, preferredMirrorId)
        if (orderedMirrors.isEmpty()) {
            return@withContext DownloadResult.Failed("no_mirrors", "当前更新配置未提供有效下载地址。")
        }

        val nodeFailures = mutableListOf<DownloadResult.NodeFailure>()

        for (mirror in orderedMirrors) {
            coroutineContext.ensureActive()
            val mirrorPartFile = if (mirror.encoding == "aes-256-ctr") {
                File(partFile.parentFile, "${partFile.name}.enc")
            } else {
                partFile
            }
            if (mirror.encoding == "aes-256-ctr") {
                // Encrypted transport needs space for both ciphertext and resulting APK.
                val need = manifest.apkSizeBytes * 2 + DeltaPolicy.STORAGE_RESERVE_BYTES - mirrorPartFile.length()
                val free = runCatching { StatFs(updatesDirectory().absolutePath).availableBytes }.getOrDefault(0L)
                if (free < need) {
                    nodeFailures += DownloadResult.NodeFailure(mirror.id, "insufficient_storage", "加密下载需要额外存储空间。")
                    continue
                }
            }
            val attempt = downloadFromSingleMirror(manifest, mirror, mirrorPartFile, finalFile, onProgress)
            if (attempt is DownloadResult.Success) {
                if (mirror.encoding == "aes-256-ctr" &&
                    ApkVerifier.computeFileSha256(attempt.apkFile) != manifest.sha256) {
                    attempt.apkFile.delete()
                    nodeFailures += DownloadResult.NodeFailure(mirror.id, "sha256_mismatch", "加密安装包完整性校验未通过。")
                    continue
                }
                return@withContext attempt
            } else if (attempt is DownloadResult.Failed) {
                nodeFailures += attempt.nodeFailures.ifEmpty {
                    listOf(DownloadResult.NodeFailure(mirror.id, attempt.errorCode, attempt.errorMessage))
                }
            }
        }

        val important = nodeFailures.firstOrNull {
            it.errorCode == "credential_expired" || it.errorCode == "device_authorization_invalid"
        }
        val last = nodeFailures.lastOrNull()
        DownloadResult.Failed(
            errorCode = important?.errorCode ?: last?.errorCode ?: "download_failed",
            errorMessage = nodeFailures.joinToString("；") { "${it.nodeId}: ${it.message}" }.ifBlank { "下载失败，请检查网络连接后重试。" },
            nodeFailures = nodeFailures,
        )
    } }

    /** The dialog's estimate uses the same exact-base proof and space admission as downloadApk. */
    internal suspend fun previewDelta(manifest: UpdateManifest): ApkDelta? = withContext(Dispatchers.IO) {
        if (manifest.policyExpiresAtEpochMs <= System.currentTimeMillis() || !manifest.updateEnabled) return@withContext null
        val final=targetApkFile(manifest)
        val part=partApkFile(manifest)
        // A resumable full download (or an already complete candidate) is not a new delta transfer.
        if (part.exists() || File(part.parentFile,"${part.name}.enc").exists() || final.exists()) return@withContext null
        try { eligibleDelta(manifest) } catch (ce: CancellationException) { throw ce } catch (_: Exception) { null }
    }

    private fun eligibleDelta(manifest: UpdateManifest): ApkDelta? {
        if(manifest.deltaPackages.isEmpty()) return null
        val source=File(context.applicationInfo.sourceDir)
        val initialSize=source.length(); val initialMtime=source.lastModified()
        val delta=DeltaPolicy.select(manifest,BuildConfig.VERSION_CODE.toLong(),source,
            !context.applicationInfo.splitSourceDirs.isNullOrEmpty()) ?: return null
        if(source.length()!=initialSize || source.lastModified()!=initialMtime) return null
        val available=runCatching { StatFs(updatesDirectory().absolutePath).availableBytes }.getOrDefault(0L)
        return delta.takeIf { available>=DeltaPolicy.requiredSpace(it,manifest.apkSizeBytes) }
    }

    private suspend fun tryDelta(
        manifest: UpdateManifest,
        preferredMirrorId: String,
        finalFile: File,
        onProgress: (DownloadSnapshot) -> Unit,
    ): DownloadResult? {
        val source = File(context.applicationInfo.sourceDir)
        val delta = try { eligibleDelta(manifest) } catch (ce: CancellationException) { throw ce }
            catch (_: Exception) { null } ?: return null
        val name = "tingyu-${manifest.latestVersionCode}-${manifest.sha256.take(12)}-delta-${delta.patchSha256.take(16)}"
        // Safe on the serialized download path: remove only this target's abandoned temporary outputs.
        updatesDirectory().listFiles()?.filter { it.name.startsWith("$name-") && it.name.endsWith(".rebuilt.apk") }
            ?.forEach { it.delete() }
        val patch = File(updatesDirectory(), "$name.patch")
        val partial = File(updatesDirectory(), "$name.patch.part")
        // Independent temporary output, never a file the installer can see while patching.
        val reconstructed = File(updatesDirectory(), "$name-${UUID.randomUUID()}.rebuilt.apk")
        var cancelled = false
        try {
            val mirrors = buildOrderedMirrors(delta.mirrors, preferredMirrorId)
            val patchManifest = manifest.copy(apkSizeBytes = delta.patchSizeBytes, sha256 = delta.patchSha256,
                downloadUrls = mirrors, deltaPackages = emptyList())
            var node: DownloadMirror? = null
            for (mirror in mirrors) {
                coroutineContext.ensureActive()
                val mirrorPart = if (mirror.encoding == "aes-256-ctr") File(partial.parentFile, "${partial.name}.enc") else partial
                val attempt = downloadFromSingleMirror(patchManifest, mirror, mirrorPart, patch,
                    onProgress = { snap -> onProgress(snap.copy(isDelta = true)) }, strictSize = true)
                if (attempt is DownloadResult.Success) {
                    if (patch.length() == delta.patchSizeBytes &&
                        ApkVerifier.computeFileSha256(patch) == delta.patchSha256) {
                        node = mirror
                        break
                    }
                    // A corrupt mirror cannot feed the native decoder or be reused as a resume base.
                    patch.delete()
                    mirrorPart.delete()
                } else if (attempt is DownloadResult.Failed && manifest.channel == "private_beta" && mirror.encoding.isEmpty() &&
                    attempt.errorCode in setOf("credential_expired", "device_authorization_invalid")) {
                    // Reuse existing private policy refresh; do not bypass an explicit denial via
                    // an alternate node. Preserve the normal 401/403 handling in UpdateManager.
                    return attempt.copy(nodeFailures = listOf(DownloadResult.NodeFailure(mirror.id,
                        attempt.errorCode, attempt.errorMessage)))
                }
            }
            if (node == null) return null
            coroutineContext.ensureActive()
            onProgress(DownloadSnapshot(phase = DownloadPhase.VERIFYING, downloadedBytes = delta.patchSizeBytes,
                totalBytes = delta.patchSizeBytes, activeNodeId = node.id, activeNodeLabel = node.label, isDelta = true))
            // Verify the current installed base again after download, before invoking the decoder.
            if (source.length() != delta.baseSizeBytes || ApkVerifier.computeFileSha256(source) != delta.baseSha256) return null
            val status = DeltaNative.apply(source.absolutePath, patch.absolutePath, reconstructed.absolutePath,
                delta.baseSizeBytes, delta.patchSizeBytes, manifest.apkSizeBytes)
            coroutineContext.ensureActive()
            if (status != 0 || reconstructed.length() != manifest.apkSizeBytes) return null
            if (ApkVerifier.computeFileSha256(reconstructed) != manifest.sha256) return null
            // Same verifier as the complete download pipeline, before exposing the target file.
            if (ApkVerifier.verifyDownloadedApk(context, reconstructed, manifest,
                    BuildConfig.VERSION_CODE.toLong()) !is ApkVerifyResult.Valid) return null
            coroutineContext.ensureActive()
            if (!reconstructed.renameTo(finalFile)) return null
            return DownloadResult.Success(finalFile, node, usedDelta = true)
        } catch (ce: CancellationException) {
            cancelled = true
            throw ce
        } catch (_: LinkageError) {
            return null
        } catch (_: Exception) {
            return null
        } finally {
            reconstructed.delete()
            patch.delete()
            if (!cancelled) {
                partial.delete()
                File(partial.parentFile, "${partial.name}.enc").delete()
            }
        }
    }

    private suspend fun downloadFromSingleMirror(
        manifest: UpdateManifest,
        mirror: DownloadMirror,
        partFile: File,
        finalFile: File,
        onProgress: (DownloadSnapshot) -> Unit,
        strictSize: Boolean = false,
    ): DownloadResult {
        var resumeFrom = if (partFile.exists()) partFile.length() else 0L
        if (manifest.apkSizeBytes > 0L && resumeFrom > manifest.apkSizeBytes) {
            runCatching { partFile.delete() }
            resumeFrom = 0L
        }

        val reqBuilder = Request.Builder()
            .url(mirror.url)
            .header("User-Agent", "Tingyu-Android-Updater/1.0")
            .get()
        if (resumeFrom > 0L) {
            reqBuilder.header("Range", "bytes=$resumeFrom-")
        }

        return try {
            // Delta tickets must not be forwarded by redirects; stable assets may redirect to HTTPS CDN.
            val client = if (strictSize) httpClient.newBuilder().followSslRedirects(false)
                .followRedirects(manifest.channel != "private_beta" || mirror.encoding == "aes-256-ctr")
                .connectTimeout(7, TimeUnit.SECONDS).readTimeout(12, TimeUnit.SECONDS)
                .callTimeout(40, TimeUnit.SECONDS).build() else httpClient
            client.newCall(reqBuilder.build()).execute().use { response ->
                if (response.code == 416) {
                    // Range 越界：重置分片文件
                    runCatching { partFile.delete() }
                    return DownloadResult.Failed("range_not_satisfiable", "断点续传范围失效，请重试。")
                }
                if (!response.isSuccessful && response.code != 206) {
                    val code = when (response.code) {
                        401 -> "credential_expired"
                        403 -> "device_authorization_invalid"
                        404 -> "file_missing"
                        else -> "http_${response.code}"
                    }
                    return DownloadResult.Failed(
                        code,
                        "${mirror.label} 响应异常（HTTP ${response.code}）。",
                    )
                }

                val responseRange = response.header("Content-Range")
                val rangeMatch = responseRange?.let { Regex("^bytes (\\d+)-(\\d+)/(\\d+)$").matchEntire(it) }
                if (response.code == 206 &&
                    (rangeMatch == null || rangeMatch.groupValues[1].toLongOrNull() != resumeFrom ||
                        rangeMatch.groupValues[2].toLongOrNull()?.let { it < resumeFrom || it >= manifest.apkSizeBytes } != false ||
                        rangeMatch.groupValues[3].toLongOrNull() != manifest.apkSizeBytes)) {
                    return DownloadResult.Failed("resume_mismatch", "${mirror.label} 返回的续传范围与当前版本文件不一致。")
                }
                val isPartial = response.code == 206 && resumeFrom > 0L
                val startOffset = if (isPartial) resumeFrom else 0L
                val body = response.body ?: return DownloadResult.Failed("empty_body", "${mirror.label} 返回空内容。")
                val contentLength = body.contentLength()
                if (response.code == 206 && contentLength >= 0L && rangeMatch != null &&
                    rangeMatch.groupValues[2].toLong() - rangeMatch.groupValues[1].toLong() + 1L != contentLength) {
                    return DownloadResult.Failed("resume_mismatch", "${mirror.label} 返回的续传长度与范围不一致。")
                }
                val totalBytes = when {
                    rangeMatch != null -> rangeMatch.groupValues[3].toLong()
                    contentLength > 0L -> startOffset + contentLength
                    manifest.apkSizeBytes > 0L -> manifest.apkSizeBytes
                    else -> -1L
                }

                onProgress(
                    DownloadSnapshot(
                        phase = DownloadPhase.DOWNLOADING,
                        downloadedBytes = startOffset,
                        totalBytes = totalBytes,
                        speedBytesPerSec = 0L,
                        activeNodeId = mirror.id,
                        activeNodeLabel = mirror.label,
                    )
                )

                var downloaded = startOffset
                var windowStartMs = System.currentTimeMillis()
                var windowBytes = 0L
                var smoothedSpeed = 0L
                val buffer = ByteArray(32 * 1024)

                body.byteStream().use { input ->
                    FileOutputStream(partFile, isPartial).use { output ->
                        while (true) {
                            coroutineContext.ensureActive()
                            val read = input.read(buffer)
                            if (read < 0) break
                            if (read == 0) continue
                            if (strictSize && downloaded + read > manifest.apkSizeBytes) {
                                output.close()
                                partFile.delete()
                                return DownloadResult.Failed("size_overflow", "增量包超出签名清单规定大小。")
                            }
                            output.write(buffer, 0, read)
                            downloaded += read
                            windowBytes += read

                            if (manifest.apkSizeBytes > 0L && downloaded > manifest.apkSizeBytes + 1024L * 1024L) {
                                output.close()
                                runCatching { partFile.delete() }
                                return DownloadResult.Failed("size_overflow", "下载数据超出预期安装包大小，已中止。")
                            }

                            val now = System.currentTimeMillis()
                            val elapsed = now - windowStartMs
                            if (elapsed >= 250L) {
                                val instantSpeed = (windowBytes * 1000L) / elapsed.coerceAtLeast(1L)
                                smoothedSpeed = if (smoothedSpeed == 0L) instantSpeed else (smoothedSpeed * 6 + instantSpeed * 4) / 10
                                windowStartMs = now
                                windowBytes = 0L
                                onProgress(
                                    DownloadSnapshot(
                                        phase = DownloadPhase.DOWNLOADING,
                                        downloadedBytes = downloaded,
                                        totalBytes = totalBytes,
                                        speedBytesPerSec = smoothedSpeed,
                                        activeNodeId = mirror.id,
                                        activeNodeLabel = mirror.label,
                                    )
                                )
                            }
                        }
                        output.flush()
                    }
                }

                if (manifest.apkSizeBytes > 0L && partFile.length() != manifest.apkSizeBytes) {
                    return DownloadResult.Failed(
                        "incomplete_stream",
                        "${mirror.label} 下载未完整结束（已收 ${partFile.length()} / ${manifest.apkSizeBytes} 字节），可点击继续下载。",
                    )
                }

                if (finalFile.exists()) runCatching { finalFile.delete() }
                if (mirror.encoding == "aes-256-ctr") {
                    if (mirror.ciphertextSha256.isNotEmpty() && ApkVerifier.computeFileSha256(partFile) != mirror.ciphertextSha256) {
                        partFile.delete()
                        return DownloadResult.Failed("ciphertext_sha_mismatch", "加密下载包完整性校验未通过。")
                    }
                    val keyBytes = Base64.decode(mirror.assetKeyB64, Base64.NO_WRAP)
                    val ivBytes = Base64.decode(mirror.ivB64, Base64.NO_WRAP)
                    if (keyBytes.size != 32 || ivBytes.size != 16) {
                        runCatching { partFile.delete() }
                        return DownloadResult.Failed("invalid_cipher_params", "加密内测包解密参数无效。")
                    }
                    val cipher = Cipher.getInstance("AES/CTR/NoPadding")
                    cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(keyBytes, "AES"), IvParameterSpec(ivBytes))
                    FileInputStream(partFile).use { fis ->
                        CipherInputStream(fis, cipher).use { cis ->
                            FileOutputStream(finalFile).use { fos ->
                                val decBuf = ByteArray(32 * 1024)
                                while (true) {
                                    coroutineContext.ensureActive()
                                    val n = cis.read(decBuf)
                                    if (n < 0) break
                                    if (n > 0) fos.write(decBuf, 0, n)
                                }
                                fos.flush()
                            }
                        }
                    }
                    runCatching { partFile.delete() }
                } else if (!partFile.renameTo(finalFile)) {
                    partFile.copyTo(finalFile, overwrite = true)
                    runCatching { partFile.delete() }
                }
                DownloadResult.Success(finalFile, mirror)
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            DownloadResult.Failed(
                "network_io_error",
                "${mirror.label} 网络连接中断（${e.javaClass.simpleName}），已保留已下载进度。",
            )
        }
    }

    private fun buildOrderedMirrors(
        mirrors: List<DownloadMirror>,
        preferredId: String,
    ): List<DownloadMirror> {
        return UpdateDownloadPresentation.ordered(mirrors,preferredId)
    }

    companion object {
        fun defaultDownloadHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .retryOnConnectionFailure(true)
            .build()
    }
}
