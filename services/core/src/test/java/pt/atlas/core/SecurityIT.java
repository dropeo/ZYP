package pt.atlas.core;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import pt.atlas.core.account.Account;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.support.IntegrationTest;

class SecurityIT extends IntegrationTest {

    @Test
    void requestsWithoutTokenAreRejected() throws Exception {
        mvc.perform(get("/api/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/overview")).andExpect(status().isUnauthorized());
    }

    @Test
    void customersCannotUseTheBackoffice() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        mvc.perform(get("/api/admin/overview").with(as(ana))).andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/transfers/{id}/approve", UUID.randomUUID()).with(as(ana)))
                .andExpect(status().isForbidden());
    }

    @Test
    void backofficeStaffCannotActAsCustomers() throws Exception {
        mvc.perform(get("/api/me").with(backoffice())).andExpect(status().isForbidden());
    }

    @Test
    void aValidTokenWithoutCustomerRecordIsRefused() throws Exception {
        mvc.perform(get("/api/me").with(user("ghost", "ROLE_CUSTOMER")))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_A_CUSTOMER"));
    }

    @Test
    void otherCustomersAccountsLookLikeTheyDoNotExist() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Customer rui = newCustomer("Rui Teste");
        Account ruiAccount = openAccount(rui, "CURRENT", "100.00");

        mvc.perform(get("/api/accounts/{id}/movements", ruiAccount.id()).with(as(ana)))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/accounts/{id}/statement", ruiAccount.id()).param("month", "2026-01").with(as(ana)))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/transfers").with(as(ana)).header("Idempotency-Key", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transferJson(ruiAccount, "DE89370400440532013000", "X", "10.00")))
                .andExpect(status().isNotFound());
    }

    @Test
    void internalErrorsDoNotLeakDetails() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        mvc.perform(get("/api/accounts/{id}/movements", "not-a-uuid").with(as(ana)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PARAMETER"))
                .andExpect(jsonPath("$.trace").doesNotExist());
    }
}
