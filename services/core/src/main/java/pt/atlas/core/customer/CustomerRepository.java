package pt.atlas.core.customer;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Repository;

import pt.atlas.core.common.ApiException;

@Repository
public class CustomerRepository {

    private final JdbcClient jdbc;

    public CustomerRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Customer create(String username, String fullName, String nif) {
        Customer c = new Customer(UUID.randomUUID(), username, fullName, nif);
        jdbc.sql("INSERT INTO customers (id, username, full_name, nif) VALUES (?, ?, ?, ?)")
                .params(c.id(), username, fullName, nif)
                .update();
        return c;
    }

    public Optional<Customer> findByUsername(String username) {
        return jdbc.sql("SELECT id, username, full_name, nif FROM customers WHERE username = ?")
                .param(username)
                .query(Customer.class)
                .optional();
    }

    public Optional<Customer> findById(UUID id) {
        return jdbc.sql("SELECT id, username, full_name, nif FROM customers WHERE id = ?")
                .param(id)
                .query(Customer.class)
                .optional();
    }

    public List<Customer> findAll() {
        return jdbc.sql("SELECT id, username, full_name, nif FROM customers ORDER BY full_name")
                .query(Customer.class)
                .list();
    }

    public long count() {
        return jdbc.sql("SELECT count(*) FROM customers").query(Long.class).single();
    }

    /** O utilizador autenticado tem de corresponder a um cliente registado. */
    public Customer current(Authentication auth) {
        return findByUsername(auth.getName())
                .orElseThrow(() -> new ApiException(org.springframework.http.HttpStatus.FORBIDDEN,
                        "NOT_A_CUSTOMER", "Este utilizador não tem ficha de cliente"));
    }
}
