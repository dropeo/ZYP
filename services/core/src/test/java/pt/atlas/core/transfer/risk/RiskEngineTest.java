package pt.atlas.core.transfer.risk;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.Duration;

import org.junit.jupiter.api.Test;

import pt.atlas.core.transfer.risk.RiskEngine.Context;
import pt.atlas.core.transfer.risk.RiskEngine.Decision;
import pt.atlas.core.transfer.risk.RiskEngine.Reason;

class RiskEngineTest {

    private final RiskEngine engine = new RiskEngine(new RiskEngine.Limits(
            new BigDecimal("5000"), new BigDecimal("1000"), new BigDecimal("10000"), 5, Duration.ofMinutes(10)));

    private static Context ctx(String amount, String sentToday, long recent, boolean known) {
        return new Context(new BigDecimal(amount), false, new BigDecimal(sentToday), recent, known);
    }

    @Test
    void approvesOrdinaryTransfer() {
        assertThat(engine.assess(ctx("120.00", "0", 0, true)).decision()).isEqualTo(Decision.APPROVE);
    }

    @Test
    void reviewsLargeAmounts() {
        var a = engine.assess(ctx("5000.00", "0", 0, true));
        assertThat(a.decision()).isEqualTo(Decision.REVIEW);
        assertThat(a.reasons()).containsExactly(Reason.LARGE_AMOUNT);
    }

    @Test
    void reviewsFirstTransferAboveThresholdToNewBeneficiary() {
        assertThat(engine.assess(ctx("999.99", "0", 0, false)).decision()).isEqualTo(Decision.APPROVE);
        var a = engine.assess(ctx("1000.00", "0", 0, false));
        assertThat(a.reasons()).containsExactly(Reason.NEW_BENEFICIARY);
    }

    @Test
    void reviewsBurstsOfTransfers() {
        assertThat(engine.assess(ctx("10.00", "0", 4, true)).decision()).isEqualTo(Decision.APPROVE);
        assertThat(engine.assess(ctx("10.00", "0", 5, true)).reasons()).containsExactly(Reason.VELOCITY);
    }

    @Test
    void collectsEveryReason() {
        var a = engine.assess(ctx("6000.00", "0", 9, false));
        assertThat(a.reasons()).containsExactly(Reason.LARGE_AMOUNT, Reason.NEW_BENEFICIARY, Reason.VELOCITY);
    }

    @Test
    void rejectsAboveDailyLimitBeforeAnyOtherRule() {
        assertThat(engine.assess(ctx("1000.00", "9000.00", 0, true)).decision()).isEqualTo(Decision.APPROVE);
        var a = engine.assess(ctx("1000.01", "9000.00", 9, false));
        assertThat(a.decision()).isEqualTo(Decision.REJECT);
        assertThat(a.reasons()).containsExactly(Reason.DAILY_LIMIT);
    }

    @Test
    void transfersBetweenOwnAccountsSkipTheRules() {
        var a = engine.assess(new Context(new BigDecimal("50000"), true, new BigDecimal("50000"), 99, false));
        assertThat(a.decision()).isEqualTo(Decision.APPROVE);
        assertThat(a.reasons()).isEmpty();
    }
}
