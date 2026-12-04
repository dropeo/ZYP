package pt.atlas.core.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.YearMonth;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import pt.atlas.core.customer.Customer;
import pt.atlas.core.support.IntegrationTest;

class AccountIT extends IntegrationTest {

    @Test
    void meListsAccountsAndTotal() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        openAccount(ana, "CURRENT", "100.25");
        openAccount(ana, "SAVINGS", "900.00");

        mvc.perform(get("/api/me").with(as(ana)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Ana Teste"))
                .andExpect(jsonPath("$.accounts.length()").value(2))
                .andExpect(jsonPath("$.totalBalance").value(1000.25));
    }

    @Test
    void movementsShowBothSidesWithRunningBalance() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Customer rui = newCustomer("Rui Teste");
        Account from = openAccount(ana, "CURRENT", "200.00");
        Account to = openAccount(rui, "CURRENT", "0");
        mvc.perform(post("/api/transfers").with(as(ana)).header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON).content(transferJson(from, to.iban(), "Rui Teste", "35.00")));

        mvc.perform(get("/api/accounts/{id}/movements", from.id()).with(as(ana)))
                .andExpect(jsonPath("$[0].amount").value(-35.00))
                .andExpect(jsonPath("$[0].balanceAfter").value(165.00))
                .andExpect(jsonPath("$[0].counterparty").value("Rui Teste"));
        mvc.perform(get("/api/accounts/{id}/movements", to.id()).with(as(rui)))
                .andExpect(jsonPath("$[0].amount").value(35.00))
                .andExpect(jsonPath("$[0].counterparty").value("Ana Teste"));
    }

    @Test
    void monthlySummaryIgnoresMovesBetweenOwnAccounts() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account current = openAccount(ana, "CURRENT", "500.00");
        Account savings = openAccount(ana, "SAVINGS", "0");
        mvc.perform(post("/api/transfers").with(as(ana)).header("Idempotency-Key", UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON).content(transferJson(current, savings.iban(), "Ana Teste", "200.00")));

        mvc.perform(get("/api/me/summary").with(as(ana)))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].moneyIn").value(500.00))
                .andExpect(jsonPath("$[0].moneyOut").value(0));
    }

    @Test
    void statementIsAPdf() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account current = openAccount(ana, "CURRENT", "500.00");

        byte[] pdf = mvc.perform(get("/api/accounts/{id}/statement", current.id())
                        .param("month", YearMonth.now().toString()).with(as(ana)))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("extrato-atlas-")))
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(pdf, 0, 5)).isEqualTo("%PDF-");

        mvc.perform(get("/api/accounts/{id}/statement", current.id()).param("month", "2026-13").with(as(ana)))
                .andExpect(status().isUnprocessableContent());
    }

    @Test
    void verifiesThePayeeName() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Customer rui = newCustomer("Rui Pedro Teste");
        Account ruiAccount = openAccount(rui, "CURRENT", "0");

        verify(ana, ruiAccount.iban(), "Rui Pedro Teste", "MATCH");
        verify(ana, ruiAccount.iban(), "Rui Teste", "CLOSE_MATCH");
        verify(ana, ruiAccount.iban(), "Outra Pessoa", "NO_MATCH");
        verify(ana, "DE89370400440532013000", "Alguém", "NOT_AVAILABLE");
        verify(ana, "PT50000000000000000000002", "Alguém", "INVALID_IBAN");
    }

    private void verify(Customer c, String iban, String name, String expected) throws Exception {
        mvc.perform(post("/api/payees/verify").with(as(c)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"iban\":\"%s\",\"name\":\"%s\"}".formatted(iban, name)))
                .andExpect(jsonPath("$.result").value(expected));
    }
}
