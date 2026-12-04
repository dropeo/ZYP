package pt.atlas.core.ledger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;

import pt.atlas.core.account.Account;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.ledger.LedgerService.Leg;
import pt.atlas.core.support.IntegrationTest;

class LedgerIT extends IntegrationTest {

    @Autowired
    Reconciliation reconciliation;

    @Test
    void refusesUnbalancedEntriesInCode() {
        Customer ana = newCustomer("Ana Teste");
        Account a = openAccount(ana, "CURRENT", "100.00");
        Account cash = accounts.system("CASH");

        assertThatThrownBy(() -> tx.executeWithoutResult(s -> ledger.post("X", "x", Instant.now(), List.of(
                new Leg(cash.id(), new BigDecimal("-10.00"), null),
                new Leg(a.id(), new BigDecimal("9.99"), null)))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(balance(a)).isEqualByComparingTo("100.00");
    }

    @Test
    void theDatabaseRefusesUnbalancedEntriesEvenWhenCodeIsBypassed() {
        Customer ana = newCustomer("Ana Teste");
        Account a = openAccount(ana, "CURRENT", "0");

        assertThatThrownBy(() -> tx.executeWithoutResult(s -> {
            UUID entry = UUID.randomUUID();
            jdbc.sql("INSERT INTO journal_entries (id, kind, description) VALUES (?, 'X', 'fraude')").param(entry).update();
            jdbc.sql("INSERT INTO postings (entry_id, account_id, amount, balance_after) VALUES (?, ?, 1000, 1000)")
                    .params(entry, a.id()).update();
        })).rootCause().hasMessageContaining("not balanced");
        assertThat(jdbc.sql("SELECT count(*) FROM postings WHERE account_id = ?").param(a.id()).query(Long.class).single())
                .isZero();
    }

    @Test
    void postingsAndAuditCannotBeChangedOrDeleted() {
        Customer ana = newCustomer("Ana Teste");
        Account a = openAccount(ana, "CURRENT", "100.00");

        assertThatThrownBy(() -> jdbc.sql("UPDATE postings SET amount = 1 WHERE account_id = ?").param(a.id()).update())
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbc.sql("DELETE FROM postings WHERE account_id = ?").param(a.id()).update())
                .hasMessageContaining("append-only");
        jdbc.sql("INSERT INTO audit_log (actor, action) VALUES ('t', 'T')").update();
        assertThatThrownBy(() -> jdbc.sql("DELETE FROM audit_log").update()).hasMessageContaining("append-only");
    }

    @Test
    void balancesCannotGoNegative() {
        Customer ana = newCustomer("Ana Teste");
        Account a = openAccount(ana, "CURRENT", "10.00");
        Account cash = accounts.system("CASH");

        assertThatThrownBy(() -> tx.executeWithoutResult(s -> ledger.post("X", "x", Instant.now(), List.of(
                new Leg(a.id(), new BigDecimal("-10.01"), null),
                new Leg(cash.id(), new BigDecimal("10.01"), null)))))
                .isInstanceOf(DataAccessException.class);
        assertThat(balance(a)).isEqualByComparingTo("10.00");
    }

    @Test
    void reconciliationDetectsATamperedBalance() {
        assertThat(reconciliation.run().balanced()).isTrue();
        Customer ana = newCustomer("Ana Teste");
        Account a = openAccount(ana, "CURRENT", "50.00");

        jdbc.sql("UPDATE accounts SET balance = balance + 1 WHERE id = ?").param(a.id()).update();
        Reconciliation.Report report = reconciliation.run();
        assertThat(report.balanced()).isFalse();
        assertThat(report.mismatchedAccounts()).extracting(Reconciliation.Mismatch::iban).containsExactly(a.iban());

        jdbc.sql("UPDATE accounts SET balance = balance - 1 WHERE id = ?").param(a.id()).update();
        assertThat(reconciliation.run().balanced()).isTrue();
    }
}
