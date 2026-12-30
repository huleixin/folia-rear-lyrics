package io.github.huleixin.tingyu.pro

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ProAuthStoreTest {
    @Test
    fun `pro install id, keystore PoP signing and encrypted entitlement persist independently`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = ProAuthStore(context)

        val id1 = store.getOrCreateProInstallId()
        val id2 = store.getOrCreateProInstallId()
        assertEquals(id1, id2)

        val spki = store.getOrCreateDevicePublicKeySpki()
        assertTrue(spki.length > 40)

        val sig = store.signPopPayload("POST|/api/pro/status|$id1|12345|nonce|abc")
        assertTrue(sig.length > 40)

        store.saveEntitlement(
            ProEntitlementRecord(
                accountId = "pro_acc_1",
                deviceToken = "secret_device_token_123456",
                tier = "pro",
                isPro = true,
                isLifetime = true,
                aiCallsRemaining = 12,
                workshopAccess = true,
            ),
        )
        val loaded = store.loadEntitlement()
        assertTrue(loaded.isCurrentlyPro())
        assertEquals("secret_device_token_123456", loaded.deviceToken)
        assertEquals(12, loaded.aiCallsRemaining)

        store.clearDeviceBinding()
        assertFalse(store.loadEntitlement().isCurrentlyPro())
    }

    @Test fun encryptedUnifiedGrantPersistsAcrossStoreInstancesAndClearsOnUnbind() {
        val app = ApplicationProvider.getApplicationContext<Context>()
        val now = System.currentTimeMillis()
        val grant = UnifiedProGrant(true,true,null,"paid_full_pro",now)
        val record = ProEntitlementRecord(accountId="owner",deviceToken="token",recoveryRevision=7,unifiedProGrant=grant)
        val store = ProAuthStore(app)
        store.saveEntitlement(record)
        val read = ProAuthStore(app).loadEntitlement()
        assertEquals(grant,read.unifiedProGrant)
        assertTrue(read.hasUnifiedPro(now))
        assertFalse(read.hasUnifiedPro(now+UnifiedProGrant.MAX_OFFLINE_MS))
        val prefs = app.getSharedPreferences("tingyu_pro_entitlement_v1" + BetaShop.storageSuffix, Context.MODE_PRIVATE)
        val raw = org.json.JSONObject(prefs.getString("entitlement_json", null)!!)
        prefs.edit().putString("entitlement_json",raw.put("recoveryRevision",8L).toString()).commit()
        assertFalse(ProAuthStore(app).loadEntitlement().hasUnifiedPro(now))
        store.clearDeviceBinding()
        assertFalse(ProAuthStore(app).loadEntitlement().hasUnifiedPro(now))
    }
    @Test fun missingOrUnreadableTokenNeverRestoresFeatureFlagsFromBackup() {
        val app = ApplicationProvider.getApplicationContext<Context>()
        val store=ProAuthStore(app)
        store.saveEntitlement(ProEntitlementRecord(accountId="owner",deviceToken="test-token",tier="pro",isPro=true,isLifetime=true,hifiProActive=true,hifiIsLifetime=true,isInternalTester=true))
        val prefs=app.getSharedPreferences("tingyu_pro_entitlement_v1" + BetaShop.storageSuffix,Context.MODE_PRIVATE)
        prefs.edit().putString("enc_device_token","invalid ciphertext").commit()
        val restored=ProAuthStore(app).loadEntitlement()
        assertFalse(restored.isCurrentlyPro());assertFalse(restored.isCurrentlyHifiPro());assertFalse(restored.isInternalTester)
        prefs.edit().remove("enc_device_token").commit()
        assertFalse(ProAuthStore(app).loadEntitlement().isCurrentlyPro())
    }

    @Test fun freshInstallRestoresOnceAndRetainsRequestAcrossRetryWithoutOldIdentity() {
        val app=ApplicationProvider.getApplicationContext<Context>()
        val store=ProAuthStore(app)
        assertTrue(store.beginAutomaticRestore());assertFalse(store.beginAutomaticRestore())
        val request=store.prepareDeviceRestore()!!
        assertEquals(request,ProAuthStore(app).prepareDeviceRestore())
        store.clearDeviceBinding()
        assertFalse(ProAuthStore(app).beginAutomaticRestore())
        assertFalse(ProAuthStore(app).deviceBindingRequested())
        assertTrue(request != store.prepareDeviceRestore())
    }

    @Test fun scopedIdentifierHashIsStableButRejectsInvalidAndKnownDefaultValues() {
        val raw="1234567890abcdef"
        assertEquals(DeviceScope.digest(raw),DeviceScope.digest(raw.uppercase()))
        assertEquals(64,DeviceScope.digest(raw)!!.length)
        assertTrue(DeviceScope.digest(raw)!=raw)
        assertEquals(null,DeviceScope.digest(null));assertEquals(null,DeviceScope.digest("0000000000000000"))
        assertEquals(null,DeviceScope.digest("9774d56d682e549c"));assertEquals(null,DeviceScope.digest("abc"))
    }
    @Test fun automaticRestoreRetriesNetworkFailureOnceAndAllowsEarlierInstallInitialization() {
        val app=ApplicationProvider.getApplicationContext<Context>()
        val store=ProAuthStore(app);store.getOrCreateProInstallId()
        assertTrue(store.beginAutomaticRestore(100000));store.markAutomaticRestoreOutcome(true)
        assertFalse(store.beginAutomaticRestore(101000));assertTrue(store.beginAutomaticRestore(116000))
        store.markAutomaticRestoreOutcome(true);assertFalse(store.beginAutomaticRestore(140000))
    }
    @Test fun oldBackupWithUnreadableTokenCanTryReinstallWithANewInstallId() {
        val app=ApplicationProvider.getApplicationContext<Context>()
        val store=ProAuthStore(app);val old=store.getOrCreateProInstallId()
        store.saveEntitlement(ProEntitlementRecord(accountId="owner",deviceToken="old-token",tier="pro",isPro=true,isLifetime=true))
        app.getSharedPreferences("tingyu_pro_entitlement_v1" + BetaShop.storageSuffix,Context.MODE_PRIVATE).edit().remove("enc_device_token").commit()
        val fresh=ProAuthStore(app)
        assertTrue(fresh.beginAutomaticRestore());assertTrue(fresh.prepareDeviceRestore()!!.first!=old)
    }
}
