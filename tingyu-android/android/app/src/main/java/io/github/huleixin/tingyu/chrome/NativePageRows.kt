package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageRows.kt
// Keep a bounded scroll cache. Only crossing a 100-row window asks JS for another memory slice.
internal class NativeRowsCache {
    private val rows=mutableMapOf<Int,NativePageItem>()
    private val requested=mutableSetOf<Int>()
    private var owner=""
    private var total=-1
    private var keys = emptyList<String>()
    private var accepted: NativePageSection? = null
    fun accept(section:NativePageSection){
        // The parser publishes immutable windows. A replacement with the same
        // identifiers can still carry updated artwork and titles.
        if (accepted === section) return
        accepted = section
        val append = total > 0 && section.total > total && keys.size == total &&
            section.rowKeys.size == section.total && section.rowKeys.subList(0, total) == keys
        if ((!append && (total != section.total || keys != section.rowKeys)) ||
            section.items.withIndex().any { (i, item) -> rows[section.offset+i]?.id?.let { it != item.id } == true }) {
            rows.clear(); requested.clear()
        }
        // A previously requested short final block now has new slots.
        if (append && total % 100 != 0) requested.remove(total / 100 * 100)
        total = section.total
        keys = section.rowKeys
        section.items.forEachIndexed{index,item->rows[section.offset+index]=item}
        if(rows.size>1200){
            val removed=rows.keys.filter{it<section.offset-500||it>section.offset+600}
            removed.forEach{rows.remove(it);requested.remove(it/100*100)}
        }
    }
    fun get(section:NativePageSection,index:Int):NativePageItem? =
        section.items.getOrNull(index-section.offset)
            ?: rows[index]?.takeIf { section.rowKeys.isEmpty() || section.rowKeys.getOrNull(index) == it.id }
    fun request(index:Int,session:String=""):Boolean {
        // A request sent by a retained/outgoing adapter cannot silence its successor.
        if(owner!=session){owner=session;requested.clear()}
        return requested.add(index/100*100)
    }
}
internal class NativeRowRetention(private val limit:Int=6){
    private val entries=LinkedHashMap<String,NativeRowsCache>()
    fun get(key:String):NativeRowsCache{
        val cache=entries.remove(key)?:NativeRowsCache();entries[key]=cache
        while(entries.size>limit)entries.remove(entries.keys.first())
        return cache
    }
}
private val retainedRows=NativeRowRetention()
@Composable internal fun rememberNativeRows(key:String,section:NativePageSection):NativeRowsCache {
    val cache=remember(key,section.id,section.dataKey){retainedRows.get("$key:${section.id}:${section.dataKey}")}
    SideEffect{cache.accept(section)}
    return cache
}


// Compose anchors nearby moves by key. Resolve larger mutations against the full row identities.
@Composable
internal fun PreserveNativeTrackAnchor(
    list: LazyListState, scope: String, keys: List<String>, prefix: Int = 0, locateRevision: Long = 0,
) {
    val previous = remember(list, scope) { arrayOf(keys) }
    val lastLocate = remember(list, scope) { longArrayOf(locateRevision) }
    SideEffect {
        val old = previous[0]
        val explicitLocate = locateRevision > lastLocate[0]
        previous[0] = keys
        lastLocate[0] = maxOf(lastLocate[0], locateRevision)
        if (old.isEmpty() || keys.isEmpty() || old == keys || explicitLocate) return@SideEffect
        val index = list.firstVisibleItemIndex - prefix
        val anchor = old.getOrNull(index) ?: return@SideEffect
        val next = keys.indexOf(anchor).takeIf { it >= 0 } ?: run {
            val retained = keys.toHashSet()
            val adjacent = old.subList(index, old.size).firstOrNull(retained::contains)
                ?: old.subList(0, index).lastOrNull(retained::contains)
            adjacent?.let(keys::indexOf) ?: index.coerceAtMost(keys.lastIndex)
        }
        if (next != index) list.requestScrollToItem(prefix + next, list.firstVisibleItemScrollOffset)
    }
}
