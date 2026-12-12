package io.github.huleixin.tingyu.chrome

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageRetention.kt
// Memory-only presentations bridge adapter lifetimes. Retired sessions cannot handle input;
// settings documents are never written to disk. Loading/disabled packets never replace UI.
internal class NativePageRetention(private val limit:Int=12) {
    private val frames=LinkedHashMap<String,NativePage>()
    fun updateForRoute(page:NativePage,route:String,selected:Int,target:String,packetNavigation:String,navigation:String)=
        pageBelongsToRoute(page,route,selected,target,packetNavigation,navigation)&&update(page)
    fun update(page:NativePage):Boolean{
        if(!nativePageReady(page))return false
        // Never replay a retired QR/session or account identity on the next visit.
        if (page.key == "settings:document:accounts") return true
        frames.remove(page.key);frames[page.key]=page
        while(frames.size>limit)frames.remove(frames.keys.first())
        return true
    }
    fun find(route:String,selected:Int,target:String):NativePage?=frames.values.lastOrNull{page->
        page.id==route&&(route!="home"||page.key.startsWith(if(selected==1)"library:"else"home:"))&&
            (target.isEmpty()||if(target.endsWith(":"))page.key.startsWith(target)else page.key==target)
    }
    fun clear(){frames.clear()}
    fun lastBrowsing():NativePage?=frames.values.lastOrNull{it.id in setOf("home","collection","search")}
}
internal fun nativePageReady(page:NativePage)=page.enabled&&!page.key.startsWith("settings:loading:")&&
    (!page.key.startsWith("settings:document:")||page.document!=null)
internal fun pageBelongsToRoute(page:NativePage,route:String,selected:Int,target:String,packetNavigation:String,navigation:String):Boolean =
    packetNavigation==navigation&&page.id==route&&
        (route!="home"||page.key.startsWith(if(selected==1)"library:"else"home:"))&&
        (route!="collection"||target.isEmpty()||page.key==target)&&
        (route!="settings"||target!="settings:index"||page.key in setOf("settings:index","settings:document:rear-guide"))&&
        (route!="settings"||!target.startsWith("settings:catalog:")||page.key==target)&&
        (route!="settings"||!target.startsWith("settings:document:")||page.key.startsWith(target))&&
        (route!="settings"||!target.startsWith("settings:rear:")||page.key==target)
internal class NativeRouteMotion {
    private val trail=mutableListOf<String>()
    fun previous(key:String):String? = trail.indexOfLast { it == key }.takeIf { it > 0 }?.let { trail[it - 1] }
    fun visit(key:String):Boolean {
        if(trail.lastOrNull()==key)return false
        val previous=trail.indexOfLast{it==key};val back=previous>=0
        if(back)while(trail.size>previous+1)trail.removeAt(trail.lastIndex)
        else {trail.add(key);if(trail.size>24)trail.removeAt(0)}
        return back
    }
}

// Data revisions do not retire controls; session and destination identity do.
internal fun pageInteractionIsCurrent(current:NativePage,shown:NativePage):Boolean =
    pageInteractionRejection(current,shown).isEmpty()
internal fun pageInteractionRejection(current:NativePage,shown:NativePage):String=when {
    !current.enabled->"disabled-page"
    current.session!=shown.session->"session-mismatch"
    current.key!=shown.key->"key-mismatch"
    else->""
}

// Optional for startup and older bridge clients. A later tap can preselect its
// cached page before the earlier JS callback reaches the Android main thread.
internal fun currentPrimaryRequest(request: Long, latest: Long) = request == 0L || request == latest
