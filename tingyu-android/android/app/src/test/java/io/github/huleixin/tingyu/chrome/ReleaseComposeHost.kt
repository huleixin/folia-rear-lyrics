package io.github.huleixin.tingyu.chrome

import android.content.pm.ActivityInfo
import androidx.activity.ComponentActivity
import org.junit.rules.ExternalResource
import org.junit.rules.RuleChain
import org.junit.rules.TestRule
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows

/** Release has no debug ui-test manifest; register the empty host only inside Robolectric. */
internal fun releaseComposeHost(inner: TestRule): RuleChain =
    RuleChain.outerRule(object : ExternalResource() {
        override fun before() {
            val app = RuntimeEnvironment.getApplication()
            Shadows.shadowOf(app.packageManager).addOrUpdateActivity(ActivityInfo().apply {
                name = ComponentActivity::class.java.name
                packageName = app.packageName
                applicationInfo = app.applicationInfo
                exported = true
                enabled = true
            })
        }
    }).around(inner)
