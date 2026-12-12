package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
class PlatformHeaderTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @Test fun measuredPrefixFollowsTheCardIncludingBannerAndReverseScroll() {
        var banner by mutableIntStateOf(0)
        val list = LazyListState()
        lateinit var progress: State<Float>
        compose.setContent {
            progress = rememberPlatformHeaderProgress(list, "prefix")
            LazyColumn(Modifier.size(320.dp, 420.dp), state = list) {
                item("prefix") {
                    Column {
                        Spacer(Modifier.height(32.dp))
                        Spacer(Modifier.height(banner.dp))
                        Spacer(Modifier.height(56.dp))
                    }
                }
                item("card") { Spacer(Modifier.height(78.dp)) }
                items(20) { Spacer(Modifier.height(54.dp)) }
            }
        }
        fun check(y: Int, expected: Float) {
            compose.runOnIdle { list.requestScrollToItem(0, y) }
            compose.waitForIdle()
            compose.runOnIdle {
                assertEquals(expected, progress.value, .001f)
                if (y <= 100) assertEquals(88 + banner - y,
                    list.layoutInfo.visibleItemsInfo.first { it.key == "card" }.offset)
            }
        }
        check(0, 0f)
        check(1, 1f / 88)
        check(2, 2f / 88)
        check(44, .5f)
        compose.mainClock.advanceTimeBy(500)
        compose.runOnIdle { assertEquals(.5f, progress.value, .001f) }
        check(87, 87f / 88)
        check(88, 1f)
        check(100, 1f)
        check(44, .5f)
        check(0, 0f)
        compose.runOnIdle { banner = 12 }
        compose.waitForIdle()
        check(13, .13f)
        check(50, .5f)
        compose.runOnIdle { banner = 0 }
        compose.waitForIdle()
        check(50, 50f / 88)
        check(0, 0f)
    }

    @Test fun activeControlNeverOwnsInvisiblePixels() {
        for (i in 0..100) {
            val p = i / 100f
            val active = if (usePlatformCapsule(p)) platformCapsuleAlpha(p) else platformStripAlpha(p)
            assertTrue(active > .2f)
        }
        assertEquals(0f, platformStripAlpha(.34f), 0f)
        assertEquals(1f, platformCapsuleAlpha(.5f), 0f)
    }
}
