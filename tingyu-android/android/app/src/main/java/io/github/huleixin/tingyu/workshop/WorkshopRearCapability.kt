package io.github.huleixin.tingyu.workshop

import org.json.JSONObject

/** Describes the existing verified renderer transport, not physical rear hardware or an entitlement.
 * External LSP/theme hosts have no verified workshop receipt/font transport. Never infer otherwise. */
internal fun workshopRearCapability(mode:String,supported:Boolean,themeReceipt:Boolean=false,lspReason:String?="lsp_transport_unavailable"):JSONObject {
    val normalized=mode.takeIf{it in setOf("shizuku","lsp","theme")}?:"unknown"
    val coherent=supported==(normalized=="shizuku"||normalized=="theme"&&themeReceipt||normalized=="lsp"&&lspReason==null)
    val reason=if(!coherent) "mode_changing" else when(normalized){
        "shizuku" -> "app_owned_renderer"
        "lsp" -> lspReason?:"lsp_fixed_renderer"
        "theme" -> if(themeReceipt)"theme_verified_renderer" else "theme_transport_unavailable"
        else -> "unknown_backend"
    }
    return JSONObject().put("mode",normalized).put("supported",coherent&&supported).put("reason",reason).put("fixedDefaultOnly",normalized=="lsp")
}
