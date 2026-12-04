package pt.atlas.core.account;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import pt.atlas.core.common.Iban;

@Repository
public class AccountRepository {

    /** Código de banco fictício usado nos IBAN gerados pelo Atlas. */
    public static final String BANK_CODE = "0099";
    private static final String COLUMNS =
            "id, customer_id, code, iban, name, kind, status, currency, balance, allow_negative";

    private final JdbcClient jdbc;

    public AccountRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Account openCustomerAccount(UUID customerId, String name, String kind) {
        String number = "%011d".formatted(ThreadLocalRandom.current().nextLong(1, 99_999_999_999L));
        String iban = Iban.portuguese(BANK_CODE, "0001", number);
        UUID id = UUID.randomUUID();
        jdbc.sql("INSERT INTO accounts (id, customer_id, iban, name, kind) VALUES (?, ?, ?, ?, ?)")
                .params(id, customerId, iban, name, kind)
                .update();
        return get(id);
    }

    public Account openSystemAccount(String code, String name, String iban) {
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                INSERT INTO accounts (id, code, iban, name, kind, allow_negative)
                VALUES (?, ?, ?, ?, 'SYSTEM', true)""")
                .params(id, code, iban, name)
                .update();
        return get(id);
    }

    public Account get(UUID id) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM accounts WHERE id = ?").param(id).query(Account.class).single();
    }

    /** Conta do cliente; uma conta de outra pessoa é tratada como inexistente (não revela que existe). */
    public Optional<Account> findOwned(UUID id, UUID customerId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM accounts WHERE id = ? AND customer_id = ?")
                .params(id, customerId)
                .query(Account.class)
                .optional();
    }

    public Optional<Account> findByIban(String iban) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM accounts WHERE iban = ?")
                .param(Iban.normalize(iban))
                .query(Account.class)
                .optional();
    }

    public Account system(String code) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM accounts WHERE code = ?").param(code).query(Account.class).single();
    }

    public List<Account> forCustomer(UUID customerId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM accounts WHERE customer_id = ? ORDER BY kind, created_at")
                .param(customerId)
                .query(Account.class)
                .list();
    }

    public List<Account> allCustomerAccounts() {
        return jdbc.sql("SELECT " + COLUMNS + " FROM accounts WHERE kind <> 'SYSTEM' ORDER BY created_at")
                .query(Account.class)
                .list();
    }

    /**
     * Bloqueia as contas pela ordem do id. Duas transferências em sentidos opostos entre as
     * mesmas contas pedem os bloqueios pela mesma ordem, por isso não há deadlock.
     */
    public List<Account> lockForUpdate(Collection<UUID> ids) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM accounts WHERE id IN (:ids) ORDER BY id FOR UPDATE")
                .param("ids", ids)
                .query(Account.class)
                .list();
    }

    public void setStatus(UUID id, String status) {
        jdbc.sql("UPDATE accounts SET status = ? WHERE id = ?").params(status, id).update();
    }
}
