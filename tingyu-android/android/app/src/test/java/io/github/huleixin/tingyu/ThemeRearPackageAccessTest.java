package io.github.huleixin.tingyu;
import org.junit.Test;
import static org.junit.Assert.*;
public class ThemeRearPackageAccessTest {
 @Test public void onlyExplicitPrivateBetaWithLiveAuthorizationUsesProtectedFeed(){assertTrue(ThemeRearPackages.protectedChannelPermitted("private_beta",true));assertFalse(ThemeRearPackages.protectedChannelPermitted("private_beta",false));assertFalse(ThemeRearPackages.protectedChannelPermitted("testing",true));assertFalse(ThemeRearPackages.protectedChannelPermitted("stable",true));assertFalse(ThemeRearPackages.protectedChannelPermitted(null,true));}
 @Test public void stableExportsRemainAvailableAndPrivateExportsRequireCurrentEligibility(){assertTrue(ThemeRearPackages.packageExportPermitted("stable",false));assertTrue(ThemeRearPackages.packageExportPermitted("stable",true));assertFalse(ThemeRearPackages.packageExportPermitted("private_beta",false));assertTrue(ThemeRearPackages.packageExportPermitted("private_beta",true));assertFalse(ThemeRearPackages.packageExportPermitted("testing",true));assertFalse(ThemeRearPackages.packageExportPermitted("",true));}
}
