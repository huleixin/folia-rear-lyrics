package io.github.huleixin.tingyu;

import static org.junit.Assert.assertEquals;
import org.junit.Test;

// Recovery counting must survive Activity recreation and permit an explicit manual retry.
public class WebViewRecoveryBudgetTest {
    @Test public void consecutiveRendererDeathsAreBounded() {
        WebViewRecoveryBudget budget = new WebViewRecoveryBudget();
        assertEquals(1, budget.recordDeath(100));
        assertEquals(2, budget.recordDeath(200));
        assertEquals(3, budget.recordDeath(300));
        assertEquals(WebViewRecoveryBudget.MAX_RECOVERIES + 1, budget.recordDeath(400));
        assertEquals(WebViewRecoveryBudget.MAX_RECOVERIES + 1, budget.recordDeath(500));
    }

    @Test public void quietPeriodResetsRecoveryBudget() {
        WebViewRecoveryBudget budget = new WebViewRecoveryBudget();
        budget.recordDeath(100); budget.recordDeath(200);
        assertEquals(3, budget.recordDeath(200 + WebViewRecoveryBudget.WINDOW_MS));
        assertEquals(1, budget.recordDeath(201 + 2 * WebViewRecoveryBudget.WINDOW_MS));
    }

    @Test public void manualRetryStartsWithFreshBudget() {
        WebViewRecoveryBudget budget = new WebViewRecoveryBudget();
        for (int n = 0; n < 4; n++) budget.recordDeath(n);
        budget.reset();
        assertEquals(1, budget.recordDeath(5));
    }
}
