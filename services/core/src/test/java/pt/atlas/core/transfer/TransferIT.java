package pt.atlas.core.transfer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.testcontainers.kafka.KafkaContainer;
import tools.jackson.databind.JsonNode;

import pt.atlas.core.account.Account;
import pt.atlas.core.common.ApiException;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.ledger.Reconciliation;
import pt.atlas.core.support.IntegrationTest;

class TransferIT extends IntegrationTest {

    @Autowired
    TransferService service;
    @Autowired
    Reconciliation reconciliation;
    @Autowired
    KafkaContainer kafka;

    private String send(Customer c, String key, String body, int expectedStatus) throws Exception {
        return mvc.perform(post("/api/transfers").with(as(c))
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString();
    }

    @Test
    void movesMoneyBetweenCustomersAndPublishesTheEvent() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Customer rui = newCustomer("Rui Teste");
        Account from = openAccount(ana, "CURRENT", "500.00");
        Account to = openAccount(rui, "CURRENT", "0");

        String key = UUID.randomUUID().toString();
        JsonNode t = json.readTree(send(ana, key, transferJson(from, to.iban(), "Rui Teste", "120.50"), 201));

        assertThat(t.get("status").asString()).isEqualTo("COMPLETED");
        assertThat(balance(from)).isEqualByComparingTo("379.50");
        assertThat(balance(to)).isEqualByComparingTo("120.50");
        assertThat(reconciliation.run().balanced()).isTrue();

        String transferId = t.get("id").asString();
        JsonNode event = consumeEvent(transferId);
        assertThat(event.get("type").asString()).isEqualTo("TransferCompleted");
        assertThat(event.at("/data/amount").asString()).isEqualTo("120.50");
        assertThat(event.at("/data/sourceCustomer").asString()).isEqualTo(ana.username());
        assertThat(event.at("/data/destinationCustomer").asString()).isEqualTo(rui.username());
    }

    @Test
    void repeatingARequestWithTheSameKeyDoesNotPayTwice() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Customer rui = newCustomer("Rui Teste");
        Account from = openAccount(ana, "CURRENT", "300.00");
        Account to = openAccount(rui, "CURRENT", "0");
        String key = UUID.randomUUID().toString();
        String body = transferJson(from, to.iban(), "Rui Teste", "100.00");

        String first = json.readTree(send(ana, key, body, 201)).get("id").asString();
        mvc.perform(post("/api/transfers").with(as(ana)).header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(header().string("Idempotent-Replayed", "true"))
                .andExpect(jsonPath("$.id").value(first));

        assertThat(balance(from)).isEqualByComparingTo("200.00");
        assertThat(balance(to)).isEqualByComparingTo("100.00");
    }

    @Test
    void reusingAKeyForADifferentRequestIsRefused() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "300.00");
        Account to = openAccount(newCustomer("Rui Teste"), "CURRENT", "0");
        String key = UUID.randomUUID().toString();

        send(ana, key, transferJson(from, to.iban(), "Rui Teste", "10.00"), 201);
        String error = send(ana, key, transferJson(from, to.iban(), "Rui Teste", "99.00"), 409);
        assertThat(json.readTree(error).get("code").asString()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
        assertThat(balance(from)).isEqualByComparingTo("290.00");
    }

    @Test
    void parallelRequestsWithTheSameKeyCreateOneTransfer() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "1000.00");
        Account savings = openAccount(ana, "SAVINGS", "0");
        String key = UUID.randomUUID().toString();
        var request = new TransferService.Request(from.id(), savings.iban(), "Ana Teste", new BigDecimal("50.00"), "x");

        List<TransferService.Result> results = runInParallel(10, () -> service.create(ana, request, key));

        assertThat(results).extracting(r -> r.transfer().id()).containsOnly(results.getFirst().transfer().id());
        assertThat(results).filteredOn(r -> !r.replayed()).hasSize(1);
        assertThat(balance(from)).isEqualByComparingTo("950.00");
    }

    @Test
    void concurrentTransfersNeverOverdrawTheAccount() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "1000.00");
        Account savings = openAccount(ana, "SAVINGS", "0");

        List<Object> outcomes = runInParallel(25, () -> {
            try {
                return service.create(ana, new TransferService.Request(from.id(), savings.iban(), "Ana Teste",
                        new BigDecimal("100.00"), "x"), UUID.randomUUID().toString());
            } catch (ApiException e) {
                return e.code();
            }
        });

        assertThat(outcomes).filteredOn(o -> o instanceof TransferService.Result).hasSize(10);
        assertThat(outcomes).filteredOn("INSUFFICIENT_FUNDS"::equals).hasSize(15);
        assertThat(balance(from)).isEqualByComparingTo("0.00");
        assertThat(balance(savings)).isEqualByComparingTo("1000.00");
        assertThat(reconciliation.run().balanced()).isTrue();
    }

    @Test
    void insufficientFundsIsRefusedAndTheKeyCanBeRetried() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "50.00");
        Account to = openAccount(newCustomer("Rui Teste"), "CURRENT", "0");
        String key = UUID.randomUUID().toString();
        String body = transferJson(from, to.iban(), "Rui Teste", "80.00");

        String error = send(ana, key, body, 422);
        assertThat(json.readTree(error).get("code").asString()).isEqualTo("INSUFFICIENT_FUNDS");

        tx.executeWithoutResult(s -> ledger.post("DEPOSIT", "Reforço", java.time.Instant.now(), List.of(
                new pt.atlas.core.ledger.LedgerService.Leg(accounts.system("CASH").id(), new BigDecimal("-100.00"), null),
                new pt.atlas.core.ledger.LedgerService.Leg(from.id(), new BigDecimal("100.00"), null))));
        send(ana, key, body, 201);
        assertThat(balance(from)).isEqualByComparingTo("70.00");
    }

    @Test
    void largeTransferWaitsForReviewAndMovesMoneyOnlyWhenApproved() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "8000.00");
        Account to = openAccount(newCustomer("Rui Teste"), "CURRENT", "0");

        JsonNode t = json.readTree(send(ana, UUID.randomUUID().toString(),
                transferJson(from, to.iban(), "Rui Teste", "6000.00"), 201));
        assertThat(t.get("status").asString()).isEqualTo("PENDING_REVIEW");
        assertThat(t.get("reasons").toString()).contains("LARGE_AMOUNT", "NEW_BENEFICIARY");
        assertThat(balance(from)).isEqualByComparingTo("8000.00");

        String id = t.get("id").asString();
        mvc.perform(post("/api/admin/transfers/{id}/approve", id).with(backoffice()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transfer.status").value("COMPLETED"));
        assertThat(balance(from)).isEqualByComparingTo("2000.00");
        assertThat(balance(to)).isEqualByComparingTo("6000.00");

        mvc.perform(post("/api/admin/transfers/{id}/approve", id).with(backoffice()))
                .andExpect(status().isConflict());
        assertThat(balance(to)).isEqualByComparingTo("6000.00");
    }

    @Test
    void approvalRechecksTheBalance() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "6000.00");
        Account savings = openAccount(ana, "SAVINGS", "0");
        Account to = openAccount(newCustomer("Rui Teste"), "CURRENT", "0");

        String id = json.readTree(send(ana, UUID.randomUUID().toString(),
                transferJson(from, to.iban(), "Rui Teste", "5500.00"), 201)).get("id").asString();
        send(ana, UUID.randomUUID().toString(), transferJson(from, savings.iban(), "Ana Teste", "1000.00"), 201);

        mvc.perform(post("/api/admin/transfers/{id}/approve", id).with(backoffice()))
                .andExpect(jsonPath("$.transfer.status").value("REJECTED"))
                .andExpect(jsonPath("$.transfer.reasons[?(@.code == 'INSUFFICIENT_FUNDS_AT_REVIEW')]").exists());
        assertThat(balance(from)).isEqualByComparingTo("5000.00");
    }

    @Test
    void reviewerCanRejectWithANote() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "9000.00");
        String id = json.readTree(send(ana, UUID.randomUUID().toString(),
                transferJson(from, "DE89 3704 0044 0532 0130 00", "Empresa X", "7000.00"), 201)).get("id").asString();

        mvc.perform(post("/api/admin/transfers/{id}/reject", id).with(backoffice())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Beneficiário não confirmado\"}"))
                .andExpect(jsonPath("$.transfer.status").value("REJECTED"))
                .andExpect(jsonPath("$.transfer.decisionNote").value("Beneficiário não confirmado"));
        assertThat(balance(from)).isEqualByComparingTo("9000.00");
    }

    @Test
    void dailyLimitRejectsAndRecordsTheAttempt() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "20000.00");
        Account to = openAccount(newCustomer("Rui Teste"), "CURRENT", "0");

        JsonNode t = json.readTree(send(ana, UUID.randomUUID().toString(),
                transferJson(from, to.iban(), "Rui Teste", "10000.01"), 201));
        assertThat(t.get("status").asString()).isEqualTo("REJECTED");
        assertThat(t.at("/reasons/0/code").asString()).isEqualTo("DAILY_LIMIT");
        assertThat(balance(from)).isEqualByComparingTo("20000.00");
    }

    @Test
    void transfersToOtherBanksGoThroughSepaClearing() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "500.00");
        BigDecimal clearingBefore = accounts.system(TransferService.SEPA_CLEARING).balance();

        send(ana, UUID.randomUUID().toString(), transferJson(from, "ES91 2100 0418 4502 0005 1332", "Pedro Gil", "75.00"), 201);

        assertThat(balance(from)).isEqualByComparingTo("425.00");
        assertThat(accounts.system(TransferService.SEPA_CLEARING).balance())
                .isEqualByComparingTo(clearingBefore.add(new BigDecimal("75.00")));
    }

    @Test
    void validatesTheRequest() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "500.00");

        assertThat(json.readTree(send(ana, UUID.randomUUID().toString(),
                transferJson(from, "PT50 0000 0000 0000 0000 0000 2", "X", "10.00"), 422)).get("code").asString())
                .isEqualTo("INVALID_IBAN");
        assertThat(json.readTree(send(ana, UUID.randomUUID().toString(),
                transferJson(from, from.iban(), "X", "10.00"), 422)).get("code").asString())
                .isEqualTo("SAME_ACCOUNT");
        send(ana, UUID.randomUUID().toString(), transferJson(from, "DE89370400440532013000", "X", "0.00"), 400);
        send(ana, UUID.randomUUID().toString(), transferJson(from, "DE89370400440532013000", "X", "1.001"), 400);
        send(ana, "short", transferJson(from, "DE89370400440532013000", "X", "1.00"), 400);
        mvc.perform(post("/api/transfers").with(as(ana)).contentType(MediaType.APPLICATION_JSON)
                        .content(transferJson(from, "DE89370400440532013000", "X", "1.00")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MISSING_HEADER"));
    }

    @Test
    void frozenAccountsCannotSend() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "500.00");
        mvc.perform(post("/api/admin/accounts/{id}/freeze", from.id()).with(backoffice())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Suspeita de fraude\"}"))
                .andExpect(jsonPath("$.status").value("FROZEN"));

        String error = send(ana, UUID.randomUUID().toString(),
                transferJson(from, "DE89370400440532013000", "X", "10.00"), 422);
        assertThat(json.readTree(error).get("code").asString()).isEqualTo("ACCOUNT_FROZEN");
    }

    @Test
    void everyChangeIsAudited() throws Exception {
        Customer ana = newCustomer("Ana Teste");
        Account from = openAccount(ana, "CURRENT", "500.00");
        send(ana, UUID.randomUUID().toString(), transferJson(from, "DE89370400440532013000", "X", "10.00"), 201);

        List<Map<String, Object>> rows = jdbc.sql("SELECT action, details::text AS details FROM audit_log WHERE actor = ?")
                .param(ana.username()).query().listOfRows();
        assertThat(rows).extracting(r -> r.get("action")).containsExactly("TRANSFER_CREATED");
    }

    private JsonNode consumeEvent(String transferId) {
        Properties props = new Properties();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, kafka.getBootstrapServers());
        props.put(ConsumerConfig.GROUP_ID_CONFIG, "test-" + UUID.randomUUID());
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        List<String> found = new ArrayList<>();
        try (KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props)) {
            consumer.subscribe(List.of("atlas.transfers"));
            await().atMost(Duration.ofSeconds(30)).until(() -> {
                for (ConsumerRecord<String, String> r : consumer.poll(Duration.ofMillis(500))) {
                    if (transferId.equals(r.key())) {
                        found.add(r.value());
                    }
                }
                return !found.isEmpty();
            });
        }
        return json.readTree(found.getFirst());
    }

    @SuppressWarnings("unchecked")
    private static <T> List<T> runInParallel(int n, Callable<? extends T> task) throws Exception {
        try (ExecutorService pool = Executors.newFixedThreadPool(n)) {
            List<Future<? extends T>> futures = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                futures.add(pool.submit(task));
            }
            List<T> results = new ArrayList<>();
            for (Future<? extends T> f : futures) {
                results.add(f.get());
            }
            return results;
        }
    }
}
