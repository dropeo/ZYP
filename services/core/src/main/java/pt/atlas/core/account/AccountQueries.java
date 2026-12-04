package pt.atlas.core.account;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Leituras para o ecrã do cliente e para o extrato. */
@Component
public class AccountQueries {

    public record Movement(long id, OffsetDateTime bookedAt, String kind, String description, String counterparty,
                           BigDecimal amount, BigDecimal balanceAfter) {
    }

    public record MonthTotals(String month, BigDecimal moneyIn, BigDecimal moneyOut) {
    }

    private static final String MOVEMENTS = """
            SELECT p.id, e.booked_at, e.kind, e.description, p.counterparty, p.amount, p.balance_after
            FROM postings p JOIN journal_entries e ON e.id = p.entry_id
            """;

    private final JdbcClient jdbc;

    public AccountQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<Movement> movements(UUID accountId, int limit, int offset) {
        return jdbc.sql(MOVEMENTS + " WHERE p.account_id = ? ORDER BY e.booked_at DESC, p.id DESC LIMIT ? OFFSET ?")
                .params(accountId, limit, offset)
                .query(Movement.class)
                .list();
    }

    public List<Movement> movementsBetween(UUID accountId, Instant from, Instant to) {
        return jdbc.sql(MOVEMENTS + " WHERE p.account_id = ? AND e.booked_at >= ? AND e.booked_at < ? ORDER BY e.booked_at, p.id")
                .params(accountId, Timestamp.from(from), Timestamp.from(to))
                .query(Movement.class)
                .list();
    }

    public BigDecimal balanceAt(UUID accountId, Instant at) {
        return jdbc.sql("""
                SELECT coalesce(sum(p.amount), 0) FROM postings p JOIN journal_entries e ON e.id = p.entry_id
                WHERE p.account_id = ? AND e.booked_at < ?""")
                .params(accountId, Timestamp.from(at))
                .query(BigDecimal.class)
                .single();
    }

    /**
     * Entradas e saídas por mês em todas as contas do cliente. Movimentos entre contas do próprio
     * cliente não contam: passar dinheiro para a poupança não é uma despesa.
     */
    public List<MonthTotals> monthly(UUID customerId, Instant since) {
        return jdbc.sql("""
                WITH mine AS (SELECT id FROM accounts WHERE customer_id = :customer),
                internal AS (
                    SELECT entry_id FROM postings WHERE account_id IN (SELECT id FROM mine)
                    GROUP BY entry_id HAVING count(*) > 1
                )
                SELECT to_char(date_trunc('month', e.booked_at AT TIME ZONE 'Europe/Lisbon'), 'YYYY-MM') AS month,
                       sum(CASE WHEN p.amount > 0 THEN p.amount ELSE 0 END) AS money_in,
                       sum(CASE WHEN p.amount < 0 THEN -p.amount ELSE 0 END) AS money_out
                FROM postings p JOIN journal_entries e ON e.id = p.entry_id
                WHERE p.account_id IN (SELECT id FROM mine)
                  AND p.entry_id NOT IN (SELECT entry_id FROM internal)
                  AND e.booked_at >= :since
                GROUP BY 1 ORDER BY 1""")
                .param("customer", customerId)
                .param("since", Timestamp.from(since))
                .query(MonthTotals.class)
                .list();
    }
}
