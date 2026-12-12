package io.github.huleixin.tingyu.chrome

/**
 * Called after Compose dialogs, input, editors and predictive handlers have declined Back.
 * A fresh page session is required; cached pixels never own an action.
 */
internal enum class PhoneRouteBack { LIBRARY_HOME, CLOSE_SEARCH, POP_COLLECTION, DEFER }

internal fun phoneRouteBack(route:String, tab:Int, key:String, leading:String, blocked:Boolean):PhoneRouteBack =
    when {
        blocked -> PhoneRouteBack.DEFER
        route=="home" && tab==1 && key.startsWith("library:unified:") -> PhoneRouteBack.LIBRARY_HOME
        route=="search" && leading!="back" -> PhoneRouteBack.CLOSE_SEARCH
        route=="collection" && leading=="back" -> PhoneRouteBack.POP_COLLECTION
        else -> PhoneRouteBack.DEFER
    }
