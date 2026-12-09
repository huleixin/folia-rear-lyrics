package io.github.huleixin.tingyu.chrome

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeRouteFence.kt
// A delayed WebView visual-state callback must never reopen a retired destination.
internal data class NativeRouteTicket(val generation:Long,val revision:Long)
internal class NativeRouteFence {
    private var latest=NativeRouteTicket(0,0)
    private var closed=false
    fun request(generation:Long,revision:Long):NativeRouteTicket? {
        if(closed||generation<latest.generation||generation==latest.generation&&revision<latest.revision)return null
        return NativeRouteTicket(generation,revision).also{latest=it}
    }
    fun current(ticket:NativeRouteTicket)=!closed&&latest==ticket
    fun close(){closed=true}
}
internal fun webOwnsRoutePixels(route:String,overlay:Boolean,exiting:Boolean)=
    overlay||exiting||route in setOf("stage","web","settings")

// Keep this decision out of the large Scene subcomposition. The shipped 421 dex
// reused the route-result register for the collapse guard, making visibility false.
internal fun webSurfaceVisible(route:String, overlay:Boolean, exiting:Boolean,
    minimalCollapse:Boolean, composeMinimal:Boolean, minimalBound:Boolean):Boolean {
    if (minimalCollapse) return false
    if (composeMinimal && minimalBound) return false
    return webOwnsRoutePixels(route,overlay,exiting)
}

// Keep this pure predicate outside Scene too: the 455 DEX used a conflicting
// register for its compose-entry branch and ART rejected the entire host class.
internal fun webStageDirectMorph(route:String,detour:Boolean,overlay:Boolean,hasMorph:Boolean,
    composeEntry:Boolean,exiting:Boolean,minimalCollapse:Boolean):Boolean {
    if(detour||overlay||!hasMorph)return false
    if(route=="stage"&&!composeEntry)return true
    return exiting&&!minimalCollapse
}
