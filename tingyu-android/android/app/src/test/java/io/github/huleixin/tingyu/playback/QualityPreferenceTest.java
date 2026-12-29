package io.github.huleixin.tingyu.playback;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.json.JSONObject;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35, manifest=Config.NONE)
public class QualityPreferenceTest {
    @Test public void meteredAndUnknownNetworkUseMobile() {
        assertEquals("wifi",QualityPreference.classifyNetwork(true,false,true));
        assertEquals("wifi",QualityPreference.classifyNetwork(false,true,true));
        assertEquals("mobile",QualityPreference.classifyNetwork(true,false,false));
        assertEquals("mobile",QualityPreference.classifyNetwork(false,false,true));
        assertEquals("mobile",QualityPreference.classifyNetwork(false,false,false));
    }

    @Test public void nativeResolverPreferencesFollowProviderAndNetwork() throws Exception {
        JSONObject p=new JSONObject("{\"wifi\":{\"default\":\"lossless\",\"providers\":{\"qq\":\"master\",\"netease\":\"hires\"}},\"mobile\":{\"default\":\"standard\",\"providers\":{\"qq\":\"high\",\"kugou\":\"lossless\"}}}");
        assertEquals("master",QualityPreference.resolve(p,"wifi","qq","high"));
        assertEquals("hires",QualityPreference.resolve(p,"wifi","netease","high"));
        assertEquals("lossless",QualityPreference.resolve(p,"wifi","kugou","high"));
        assertEquals("high",QualityPreference.resolve(p,"mobile","qq","high"));
        assertEquals("standard",QualityPreference.resolve(p,"mobile","netease","high"));
        assertEquals("lossless",QualityPreference.resolve(p,"mobile","kugou","high"));
        assertEquals("standard",QualityPreference.resolve(p,"mobile","other","high"));
        assertEquals("hires",QualityPreference.resolve(null,"mobile","qq","hires"));
    }
}