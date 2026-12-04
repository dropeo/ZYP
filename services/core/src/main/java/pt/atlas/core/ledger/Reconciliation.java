package pt.atlas.core.ledger;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Confirma as invariantes do razão: todos os lançamentos somam zero, a soma de todos os movimentos
 * é zero e o saldo guardado em cada conta é igual à soma dos seus movimentos.
 * Corre periodicamente e expõe o resultado como métrica, que tem um alerta associado.
 */
@Service
public class Reconciliation {

    public record Mismatch(String iban, BigDecimal storedBalance, BigDecimal ledgerBalance) {
    }

    public record Report(boolean balanced, long entries, long unbalancedEntries, BigDecimal ledgerTotal,
                         List<Mismatch> mismatchedAccounts, Instant checkedAt) {
    }

    private final JdbcClient jdbc;
    private final AtomicReference<Report> last = new AtomicReference<>();
    private final AtomicLong outboxPending = new AtomicLong();
    private final AtomicLong outboxOldestSeconds = new AtomicLong();

    public Reconciliation(JdbcClient jdbc, MeterRegistry registry) {
        this.jdbc = jdbc;
        Gauge.builder("atlas.ledger.discrepancies", () -> {
                    Report r = last.get();
                    return r == null ? 0 : r.unbalancedEntries() + r.mismatchedAccounts().size()
                            + (r.ledgerTotal().signum() == 0 ? 0 : 1);
                })
                .description("Invariantes do razão que falharam na última reconciliação")
                .register(registry);
        Gauge.builder("atlas.outbox.pending", outboxPending, AtomicLong::get)
                .description("Eventos gravados e ainda não publicados no Kafka")
                .register(registry);
        Gauge.builder("atlas.outbox.oldest.age", outboxOldestSeconds, AtomicLong::get)
                .baseUnit("seconds")
                .description("Idade do evento mais antigo por publicar")
                .register(registry);
    }

    @Transactional(readOnly = true)
    public Report run() {
        long entries = jdbc.sql("SELECT count(*) FROM journal_entries").query(Long.class).single();
        long unbalanced = jdbc.sql("""
                SELECT count(*) FROM (
                    SELECT entry_id FROM postings GROUP BY entry_id HAVING sum(amount) <> 0
                ) x""").query(Long.class).single();
        BigDecimal total = jdbc.sql("SELECT coalesce(sum(amount), 0) FROM postings").query(BigDecimal.class).single();
        List<Mismatch> mismatched = jdbc.sql("""
                SELECT a.iban, a.balance AS stored_balance, coalesce(sum(p.amount), 0) AS ledger_balance
                FROM accounts a LEFT JOIN postings p ON p.account_id = a.id
                GROUP BY a.id, a.iban, a.balance
                HAVING a.balance <> coalesce(sum(p.amount), 0)""")
                .query(Mismatch.class)
                .list();
        Report report = new Report(unbalanced == 0 && total.signum() == 0 && mismatched.isEmpty(),
                entries, unbalanced, total, mismatched, Instant.now());
        last.set(report);
        return report;
    }

    @Scheduled(fixedDelayString = "${atlas.reconciliation.interval:60s}", initialDelayString = "10s")
    public void scheduled() {
        run();
    }

    @Scheduled(fixedDelayString = "5s")
    public void outboxStats() {
        outboxPending.set(jdbc.sql("SELECT count(*) FROM outbox WHERE published_at IS NULL")
                .query(Long.class).single());
        outboxOldestSeconds.set(jdbc.sql("""
                SELECT coalesce(extract(epoch FROM now() - min(created_at)), 0)::bigint
                FROM outbox WHERE published_at IS NULL""").query(Long.class).single());
    }
}
