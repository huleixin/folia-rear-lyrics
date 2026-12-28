package io.github.huleixin.tingyu.workshop

/** Reviewed fixed-default renderer compatibility. Exact signed package versions/hashes only. */
internal object FixedBuiltinReviewed {
    internal data class Pin(val mode:String,val version:Int,val sha:String)
    fun contains(id:String):Boolean = id in pins || id in fidelityPins || id in thirdPins
    fun explicitDirectorEnabled(doc:org.json.JSONObject):Boolean {
        val rear=doc.optJSONObject("screens")?.optJSONObject("rear")?:return false
        return doc.optBoolean("installed")&&rear.optBoolean("configured")&&rear.optString("mode") in setOf("smart","random")
    }
    internal fun pinFor(id:String,version:Int):Pin? = pins[id]?.takeIf{it.version==version} ?: fidelityPins[id]?.takeIf{it.version==version} ?: thirdPins[id]?.takeIf{it.version==version}
    // Exact data ZIPs built from renderer source 233a4700cab73352fa535506f9ed69e585c764b1.
    internal val thirdPins:Map<String,Pin> = mapOf(
        "ext:tingyu.cinerama" to Pin("workshop-cinerama-fixed",1,"be532b20b4bec6a5586acefb1cc8edda78766d1eccd76f7bfd23299b681d447a"),
        "ext:tingyu.huayu" to Pin("workshop-huayu-fixed",1,"aff6e5cff99bb5b56011e43e56969cf056655be7cabc7e789a92b180b4f44005"),
        "ext:tingyu.wave-light" to Pin("workshop-wave-light-fixed",1,"cfa9c2d4d6827806d4ce9534fc7c8859fc90c65d1689c2c9bf2d11f6062b6109"),
        "ext:tingyu.visualizer-jump" to Pin("workshop-visualizer-jump-fixed",1,"61f7889338273fd1eb72a6791cd6917eea2fcc8a5f0c55a3a8bc76c2f2050518"),
        "ext:tingyu.zhaixing" to Pin("workshop-zhaixing-fixed",1,"bee2d10efa1ab3aa7bade1ab9653fc9ea27ca6b185d16444378ab3abff6eee45"),
        "ext:tingyu.cocteau-dreams" to Pin("workshop-cocteau-dreams-fixed",1,"e0a2174fb690b1991a4ad39cdef1e50bef021f9a980c682336790b03864acbf2"),
    // Exact private-beta v4 data ZIPs from frozen reviewed source a9e4c229c7d712fc0e49cdf2711ca089a8a9d49f.
        "ext:tingyu.letterpress" to Pin("workshop-letterpress-fixed",1,"787f7bfafd5e28141c12104b0cc58a279f4144a2059b050ec099075d034ec721"),
        "ext:tingyu.stellar-stub" to Pin("workshop-stellar-stub-fixed",1,"fd9832efc97c39336c29194de1b128a572b2a2536fba897f00f133edeeaddef1"),
        "ext:tingyu.sandglint" to Pin("workshop-sandglint-fixed",1,"5fb3e63922581fac934b1026236aad7cf3f90363360787e16349257c0960e0ad"),
        "ext:tingyu.lizi-665-color-gazette" to Pin("workshop-lizi-665-color-gazette-fixed",1,"9fec958a04680f4a0560c76ca8b280684259ea0496e2855c81ade649bd695dbe"),
        "ext:tingyu.lizi-663-spring-verse" to Pin("workshop-lizi-663-spring-verse-fixed",1,"3562853d9a5f29dfc7efe79a5c40cb509bc1c234ee6b84574f17ba1c1bdba990"),
        "ext:tingyu.lizi-664-deep-specimen" to Pin("workshop-lizi-664-deep-specimen-fixed",1,"53ab33187538c5244530340348714793b663f9045946e060b5667844c21adf0b"))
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
