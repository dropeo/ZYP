package pt.atlas.core.transfer;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class TransferRepository {

    private static final RowMapper<Transfer> MAPPER = TransferRepository::map;

    private final JdbcClient jdbc;

    public TransferRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(Transfer t) {
        jdbc.sql("""
                INSERT INTO transfers (id, customer_id, source_account_id, destination_iban, destination_account_id,
                    beneficiary_name, amount, description, status, risk_reasons, entry_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""")
                .params(t.id(), t.customerId(), t.sourceAccountId(), t.destinationIban(), t.destinationAccountId(),
                        t.beneficiaryName(), t.amount(), t.description(), t.status(),
                        t.riskReasons().toArray(String[]::new), t.entryId(), t.createdAt())
                .update();
    }

    public Optional<Transfer> find(UUID id) {
        return jdbc.sql("SELECT * FROM transfers WHERE id = ?").param(id).query(MAPPER).optional();
    }

    public Optional<Transfer> findOwned(UUID id, UUID customerId) {
        return jdbc.sql("SELECT * FROM transfers WHERE id = ? AND customer_id = ?")
                .params(id, customerId).query(MAPPER).optional();
    }

    public Optional<Transfer> lockPending(UUID id) {
        return jdbc.sql("SELECT * FROM transfers WHERE id = ? AND status = 'PENDING_REVIEW' FOR UPDATE")
                .param(id).query(MAPPER).optional();
    }

    public List<Transfer> forCustomer(UUID customerId, int limit) {
        return jdbc.sql("SELECT * FROM transfers WHERE customer_id = ? ORDER BY created_at DESC LIMIT ?")
                .params(customerId, limit).query(MAPPER).list();
    }

    public List<Transfer> byStatus(String status, int limit) {
        return jdbc.sql("SELECT * FROM transfers WHERE status = ? ORDER BY created_at DESC LIMIT ?")
                .params(status, limit).query(MAPPER).list();
    }

    public List<Transfer> recent(int limit) {
        return jdbc.sql("SELECT * FROM transfers ORDER BY created_at DESC LIMIT ?")
                .param(limit).query(MAPPER).list();
    }

    public void decide(UUID id, String status, UUID entryId, String staff, String note, List<String> reasons) {
        jdbc.sql("""
                UPDATE transfers SET status = ?, entry_id = ?, decided_by = ?, decision_note = ?,
                    risk_reasons = ?, decided_at = now()
                WHERE id = ?""")
                .params(status, entryId, staff, note, reasons.toArray(String[]::new), id)
                .update();
    }

    /**
     * Soma enviada a terceiros desde um instante. Concluídas e em análise contam para o limite
     * diário; transferências entre contas do próprio cliente não contam.
     */
    public BigDecimal sentSince(UUID customerId, Instant since) {
        return jdbc.sql("""
                SELECT coalesce(sum(amount), 0) FROM transfers t
                WHERE customer_id = ? AND created_at >= ? AND status IN ('COMPLETED', 'PENDING_REVIEW')
                  AND NOT EXISTS (SELECT 1 FROM accounts a
                                  WHERE a.iban = t.destination_iban AND a.customer_id = t.customer_id)""")
                .params(customerId, Timestamp.from(since))
                .query(BigDecimal.class).single();
    }

    public long countSince(UUID customerId, Instant since) {
        return jdbc.sql("SELECT count(*) FROM transfers WHERE customer_id = ? AND created_at >= ?")
                .params(customerId, Timestamp.from(since)).query(Long.class).single();
    }

    public boolean hasCompletedTransferTo(UUID customerId, String iban) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM transfers
                               WHERE customer_id = ? AND destination_iban = ? AND status = 'COMPLETED')""")
                .params(customerId, iban).query(Boolean.class).single();
    }

    private static Transfer map(ResultSet rs, int row) throws SQLException {
        return new Transfer(
                rs.getObject("id", UUID.class),
                rs.getObject("customer_id", UUID.class),
                rs.getObject("source_account_id", UUID.class),
                rs.getString("destination_iban"),
                rs.getObject("destination_account_id", UUID.class),
                rs.getString("beneficiary_name"),
                rs.getBigDecimal("amount"),
                rs.getString("description"),
                rs.getString("status"),
                Arrays.asList((String[]) rs.getArray("risk_reasons").getArray()),
                rs.getObject("entry_id", UUID.class),
                rs.getObject("created_at", OffsetDateTime.class),
                rs.getObject("decided_at", OffsetDateTime.class),
                rs.getString("decided_by"),
                rs.getString("decision_note"));
    }
}
