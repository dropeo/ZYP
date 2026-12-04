package pt.atlas.core.ledger;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Único ponto do sistema que mexe em saldos. Cada lançamento tem movimentos que somam zero:
 * o dinheiro nunca aparece nem desaparece, só muda de conta.
 */
@Service
public class LedgerService {

    /** Um movimento numa conta: positivo entra, negativo sai. */
    public record Leg(UUID accountId, BigDecimal amount, String counterparty) {
    }

    private final JdbcClient jdbc;

    public LedgerService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Tem de correr dentro de uma transação que já bloqueou as contas envolvidas. */
    @Transactional(propagation = Propagation.MANDATORY)
    public UUID post(String kind, String description, Instant bookedAt, List<Leg> legs) {
        if (legs.size() < 2) {
            throw new IllegalArgumentException("um lançamento precisa de pelo menos dois movimentos");
        }
        BigDecimal total = legs.stream().map(Leg::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (total.signum() != 0) {
            throw new IllegalArgumentException("lançamento desequilibrado: soma " + total);
        }
        UUID entryId = UUID.randomUUID();
        jdbc.sql("INSERT INTO journal_entries (id, kind, description, booked_at) VALUES (?, ?, ?, ?)")
                .params(entryId, kind, description, java.sql.Timestamp.from(bookedAt))
                .update();
        for (Leg leg : legs) {
            BigDecimal balanceAfter = jdbc.sql("UPDATE accounts SET balance = balance + ? WHERE id = ? RETURNING balance")
                    .params(leg.amount(), leg.accountId())
                    .query(BigDecimal.class)
                    .single();
            jdbc.sql("""
                    INSERT INTO postings (entry_id, account_id, amount, balance_after, counterparty)
                    VALUES (?, ?, ?, ?, ?)""")
                    .params(entryId, leg.accountId(), leg.amount(), balanceAfter, leg.counterparty())
                    .update();
        }
        return entryId;
    }
}
