package io.github.huleixin.tingyu.workshop

/** Reviewed fixed-default renderer compatibility. Exact signed package versions/hashes only. */
internal object FixedBuiltinReviewed {
    internal data class Pin(val mode:String,val version:Int,val sha:String)
    fun explicitDirectorEnabled(doc:org.json.JSONObject):Boolean {
        val rear=doc.optJSONObject("screens")?.optJSONObject("rear")?:return false
        return doc.optBoolean("installed")&&rear.optBoolean("configured")&&rear.optString("mode") in setOf("smart","random")
    }
    internal fun pinFor(id:String,version:Int):Pin? = pins[id]?.takeIf{it.version==version} ?: fidelityPins[id]?.takeIf{it.version==version} ?: thirdPins[id]?.takeIf{it.version==version}
    // Exact data ZIPs built from renderer source 2a671f709ffb2a08a000c2f9fad1c5228afa1490.
    internal val thirdPins:Map<String,Pin> = mapOf(
        "ext:tingyu.cinerama" to Pin("workshop-cinerama-fixed",1,"da131985ce3b75172dac18e1d61028dcd512fdd2f54533119dbe7b95e8af9967"),
        "ext:tingyu.huayu" to Pin("workshop-huayu-fixed",1,"3ed180ff9369ea9c3250778ae507a248015557a735f6182dc4da3ed4214c0b2d"),
        "ext:tingyu.wave-light" to Pin("workshop-wave-light-fixed",1,"47a33b09a62345ef223fc2f3dcef1c786332e1a4ec5147ca72e4bebd7eb93315"),
        "ext:tingyu.visualizer-jump" to Pin("workshop-visualizer-jump-fixed",1,"91204dfa2c3c4e064eaa07444db5d8ecbfba9c5a28f33804b01deee8d16c057e"),
        "ext:tingyu.zhaixing" to Pin("workshop-zhaixing-fixed",1,"0eeda1dacf6e77bc9be5328a70b82c425052418bc0dddd7e58d521dcf864fd6f"),
        "ext:tingyu.cocteau-dreams" to Pin("workshop-cocteau-dreams-fixed",1,"67d1751c41f918894453591215353964a8d2067c8916b694b2efc9d38cf31d2b"))
    internal val fidelityPins:Map<String,Pin> = mapOf(
        "ext:tingyu.hz52" to Pin("workshop-hz52-v2-fixed",2,"30b4bf1f0fad79940d7aa7fbbc1745f9199c91387261723acffb6c9f47fd8643"),
        "ext:tingyu.iron-time" to Pin("workshop-iron-time-v2-fixed",2,"950090f5017d2fd0e3b5bf28a47b709d03be328a6035a1e52f007b22d21fc45d"),
        "ext:tingyu.word-tide" to Pin("workshop-word-tide-v2-fixed",2,"70dcc3f9e8024b62be6b41fdb05a23e0f845bd36aef237d235255da73e9a8eee"),
        "ext:tingyu.vinyl" to Pin("workshop-vinyl-v2-fixed",2,"8117d52ec59e84b83e8c034447f6863da1734f401825734ec4f53c233d91af4e"))
    val pins=mapOf(
        WORKSHOP_SCENE_ID to Pin("workshop-scene-shift-fixed",3,"acae0057a4cd868e45d5370ea66c9f54f2709a790b72e522d30bcea1af61ef02"),
        WORKSHOP_PIXEL_ID to Pin("workshop-pixel-journey-fixed",3,"62853c46d1a3685f70867eb56c7c8781173992acb6934bfa097c2f5068fc465a"),
        WORKSHOP_MOON_ID to Pin("workshop-moonfall-fixed",3,"57c6e72101b6b04b4150c4dfd90017f019e2bf3b0137eaf63195a01ab213a232"),
        WORKSHOP_SWEET_ID to Pin("workshop-sweet-lyrics-fixed",2,"2db0373af242453bc1770aa2e9347bd66d9472ab34bfc78555b256c4e9950b66"),
        "ext:tingyu.hz52" to Pin("workshop-hz52-fixed",1,"8e1a5b46510c3cd224e991df83317d587a9a5334daa949118545f09882a9abd8"),
        "ext:tingyu.iron-time" to Pin("workshop-iron-time-fixed",1,"d9601381463c6f8773843403bcc305e0da21a86d55a90c3c471d21700d299ead"),
        "ext:tingyu.word-tide" to Pin("workshop-word-tide-fixed",1,"9579a3cfe4027dbdd18f9039acde6039220bb782f1c006c25b7c7943f86d3771"),
        "ext:tingyu.vinyl" to Pin("workshop-vinyl-fixed",1,"82528e26ab89ebc8217b4b7e5af924944ff41cd71eba07f72de2f3e904a0e931"))
}
internal data class FixedBuiltinCandidate(val id:String,val mode:String,val version:Int,val sha:String,val access:String,val generation:Long,val name:String)
internal data class FixedBuiltinCandidates(val generation:Long,val rows:List<FixedBuiltinCandidate>)
internal data class FixedBuiltinSelection(val candidate:FixedBuiltinCandidate,val identity:WorkshopTrackIdentity?,val generation:Long)
