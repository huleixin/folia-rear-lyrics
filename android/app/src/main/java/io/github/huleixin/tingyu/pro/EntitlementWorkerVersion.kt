package io.github.huleixin.tingyu.pro

import io.github.huleixin.tingyu.BuildConfig
import okhttp3.Request

// EntitlementWorkerVersion.kt — authorized beta clients can select the isolated Worker version.
internal fun Request.Builder.addEntitlementVersionOverride(origin: String): Request.Builder {
    val version = BuildConfig.ENTITLEMENTS_WORKER_VERSION
    if (version.isNotEmpty() && origin.trimEnd('/') in enabledOrigins) {
        header("Cloudflare-Workers-Version-Overrides", "tingyu-feedback-api=\"$version\"")
    }
    return this
}

private val enabledOrigins = setOf("https://feedback.20262000.xyz", "https://tingyu-feedback-api.2473297053.workers.dev")
