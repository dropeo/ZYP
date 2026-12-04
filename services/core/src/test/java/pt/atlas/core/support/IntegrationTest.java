package pt.atlas.core.support;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import pt.atlas.core.account.Account;
import pt.atlas.core.account.AccountRepository;
import pt.atlas.core.common.Iban;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.customer.CustomerRepository;
import pt.atlas.core.ledger.LedgerService;
import pt.atlas.core.ledger.LedgerService.Leg;
import pt.atlas.core.transfer.TransferService;

@SpringBootTest(properties = {
        "atlas.demo-data=false",
        "atlas.outbox.poll-interval=100ms",
        "atlas.reconciliation.interval=1h"})
@AutoConfigureMockMvc
@Import(Containers.class)
public abstract class IntegrationTest {

    @Autowired
    protected MockMvc mvc;
    @Autowired
    protected JdbcClient jdbc;
    @Autowired
    protected JsonMapper json;
    @Autowired
    protected CustomerRepository customers;
    @Autowired
    protected AccountRepository accounts;
    @Autowired
    protected LedgerService ledger;
    @Autowired
    protected TransactionTemplate tx;

    /** Cada teste cria os seus próprios clientes, por isso os testes não dependem uns dos outros. */
    protected Customer newCustomer(String name) {
        ensureSystemAccounts();
        String username = "u" + UUID.randomUUID().toString().substring(0, 12);
        String nif = String.valueOf(100_000_000 + Math.floorMod(UUID.randomUUID().hashCode(), 899_999_999));
        return customers.create(username, name, nif);
    }

    protected Account openAccount(Customer c, String kind, String funding) {
        Account account = accounts.openCustomerAccount(c.id(), kind.equals("SAVINGS") ? "Poupança" : "Conta à ordem", kind);
        BigDecimal amount = new BigDecimal(funding);
        if (amount.signum() > 0) {
            Account cash = accounts.system("CASH");
            tx.executeWithoutResult(s -> ledger.post("DEPOSIT", "Depósito", Instant.now(), List.of(
                    new Leg(cash.id(), amount.negate(), c.fullName()),
                    new Leg(account.id(), amount, "Balcão"))));
        }
        return account;
    }

    protected BigDecimal balance(Account a) {
        return accounts.get(a.id()).balance();
    }

    protected static RequestPostProcessor as(Customer c) {
        return user(c.username(), "ROLE_CUSTOMER");
    }

    protected static RequestPostProcessor backoffice() {
        return user("helena", "ROLE_BACKOFFICE");
    }

    protected static RequestPostProcessor user(String username, String role) {
        return jwt().jwt(j -> j.subject(username).claim("preferred_username", username))
                .authorities(new SimpleGrantedAuthority(role));
    }

    protected String transferJson(Account from, String iban, String name, String amount) {
        return """
                {"sourceAccountId":"%s","destinationIban":"%s","beneficiaryName":"%s","amount":%s,"description":"Teste"}"""
                .formatted(from.id(), iban, name, amount);
    }

    protected JsonNode body(org.springframework.test.web.servlet.ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private synchronized void ensureSystemAccounts() {
        if (accounts.findByIban(Iban.portuguese(AccountRepository.BANK_CODE, "0000", "00000000001")).isPresent()) {
            return;
        }
        accounts.openSystemAccount(TransferService.SEPA_CLEARING, "Compensação SEPA",
                Iban.portuguese(AccountRepository.BANK_CODE, "0000", "00000000001"));
        accounts.openSystemAccount("CARD_NETWORK", "Rede de cartões",
                Iban.portuguese(AccountRepository.BANK_CODE, "0000", "00000000002"));
        accounts.openSystemAccount("CASH", "Caixa", Iban.portuguese(AccountRepository.BANK_CODE, "0000", "00000000003"));
    }
}
