package pt.atlas.core.transfer.risk;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Regras de risco avaliadas antes de o dinheiro se mover. Cada regra pode mandar a transferência
 * para análise manual (REVIEW) ou recusá-la (REJECT); a decisão final é a mais severa.
 * Transferências entre contas do próprio cliente não passam pelas regras.
 */
@Component
@EnableConfigurationProperties(RiskEngine.Limits.class)
public class RiskEngine {

    public enum Decision { APPROVE, REVIEW, REJECT }

    public enum Reason {
        DAILY_LIMIT("Ultrapassa o limite diário de transferências"),
        LARGE_AMOUNT("Montante elevado"),
        NEW_BENEFICIARY("Primeira transferência para este IBAN com montante acima do habitual"),
        VELOCITY("Muitas transferências num curto espaço de tempo"),
        INSUFFICIENT_FUNDS_AT_REVIEW("Saldo insuficiente no momento da aprovação"),
        ACCOUNT_FROZEN_AT_REVIEW("Conta bloqueada no momento da aprovação"),
        REJECTED_BY_REVIEWER("Recusada pela equipa de análise");

        private final String label;

        Reason(String label) {
            this.label = label;
        }

        public String label() {
            return label;
        }
    }

    @ConfigurationProperties("atlas.risk")
    public record Limits(BigDecimal reviewAbove, BigDecimal newBeneficiaryReviewAbove, BigDecimal dailyLimit,
                         int velocityMaxTransfers, Duration velocityWindow) {
    }

    /** O que se sabe sobre a transferência e o histórico do cliente no momento do pedido. */
    public record Context(BigDecimal amount, boolean betweenOwnAccounts, BigDecimal sentToday,
                          long transfersInWindow, boolean knownBeneficiary) {
    }

    public record Assessment(Decision decision, List<Reason> reasons) {
    }

    private final Limits limits;

    public RiskEngine(Limits limits) {
        this.limits = limits;
    }

    public Limits limits() {
        return limits;
    }

    public Assessment assess(Context ctx) {
        if (ctx.betweenOwnAccounts()) {
            return new Assessment(Decision.APPROVE, List.of());
        }
        if (ctx.sentToday().add(ctx.amount()).compareTo(limits.dailyLimit()) > 0) {
            return new Assessment(Decision.REJECT, List.of(Reason.DAILY_LIMIT));
        }
        List<Reason> reasons = new ArrayList<>();
        if (ctx.amount().compareTo(limits.reviewAbove()) >= 0) {
            reasons.add(Reason.LARGE_AMOUNT);
        }
        if (!ctx.knownBeneficiary() && ctx.amount().compareTo(limits.newBeneficiaryReviewAbove()) >= 0) {
            reasons.add(Reason.NEW_BENEFICIARY);
        }
        if (ctx.transfersInWindow() >= limits.velocityMaxTransfers()) {
            reasons.add(Reason.VELOCITY);
        }
        return new Assessment(reasons.isEmpty() ? Decision.APPROVE : Decision.REVIEW, List.copyOf(reasons));
    }
}
