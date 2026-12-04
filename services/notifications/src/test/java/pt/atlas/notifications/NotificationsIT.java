package pt.atlas.notifications;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.util.List;
import java.util.Properties;
import java.util.UUID;

import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest
@AutoConfigureMockMvc
@Import(NotificationsIT.Containers.class)
class NotificationsIT {

    @TestConfiguration(proxyBeanMethods = false)
    static class Containers {
        @Bean
        @ServiceConnection
        PostgreSQLContainer postgres() {
            return new PostgreSQLContainer("postgres:18-alpine");
        }

        @Bean
        @ServiceConnection
        KafkaContainer kafka() {
            return new KafkaContainer("apache/kafka:4.4.0");
        }
    }

    @Autowired
    MockMvc mvc;
    @Autowired
    KafkaTemplate<String, String> kafka;
    @Autowired
    KafkaContainer kafkaContainer;
    @Autowired
    JdbcClient jdbc;

    private static RequestPostProcessor as(String username) {
        return jwt().jwt(j -> j.subject(username).claim("preferred_username", username))
                .authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER"));
    }

    private static String event(UUID eventId, String type, String from, String to) {
        return """
                {"eventId":"%s","type":"%s","occurredAt":"2026-12-04T10:00:00Z","data":{
                  "transferId":"%s","status":"COMPLETED","amount":"1250.50","currency":"EUR",
                  "sourceIban":"PT50009900010000000000101","sourceCustomer":"%s","sourceName":"Ana Ribeiro",
                  "destinationIban":"PT50009900010000000000202","destinationCustomer":%s,
                  "beneficiaryName":"Rui Costa","description":"Renda","reasons":[]}}"""
                .formatted(eventId, type, UUID.randomUUID(), from, to == null ? "null" : "\"" + to + "\"");
    }

    private long count(String username) {
        return jdbc.sql("SELECT count(*) FROM notifications WHERE username = ?").param(username)
                .query(Long.class).single();
    }

    @Test
    void completedTransferNotifiesSenderAndReceiver() throws Exception {
        String ana = "ana-" + UUID.randomUUID();
        String rui = "rui-" + UUID.randomUUID();
        kafka.send("atlas.transfers", "k", event(UUID.randomUUID(), "TransferCompleted", ana, rui)).get();

        await().atMost(Duration.ofSeconds(30)).until(() -> count(ana) == 1 && count(rui) == 1);
        mvc.perform(get("/api/notifications").with(as(ana)))
                .andExpect(jsonPath("$.unread").value(1))
                .andExpect(jsonPath("$.items[0].title").value("Transferência enviada"))
                .andExpect(jsonPath("$.items[0].body").value(org.hamcrest.Matchers.containsString("250,50")));
        mvc.perform(get("/api/notifications").with(as(rui)))
                .andExpect(jsonPath("$.items[0].kind").value("RECEIVED"))
                .andExpect(jsonPath("$.items[0].body").value(org.hamcrest.Matchers.startsWith("De Ana Ribeiro")));
    }

    @Test
    void duplicateDeliveriesCreateOneNotification() throws Exception {
        String ana = "ana-" + UUID.randomUUID();
        UUID eventId = UUID.randomUUID();
        String payload = event(eventId, "TransferHeld", ana, null);
        for (int i = 0; i < 3; i++) {
            kafka.send("atlas.transfers", "k", payload).get();
        }
        String marker = "ana-" + UUID.randomUUID();
        kafka.send("atlas.transfers", "k", event(UUID.randomUUID(), "TransferHeld", marker, null)).get();

        await().atMost(Duration.ofSeconds(30)).until(() -> count(marker) == 1);
        assertThat(count(ana)).isEqualTo(1);
    }

    @Test
    void customersOnlySeeAndChangeTheirOwnNotifications() throws Exception {
        String ana = "ana-" + UUID.randomUUID();
        kafka.send("atlas.transfers", "k", event(UUID.randomUUID(), "TransferRejected", ana, null)).get();
        await().atMost(Duration.ofSeconds(30)).until(() -> count(ana) == 1);
        UUID id = jdbc.sql("SELECT id FROM notifications WHERE username = ?").param(ana).query(UUID.class).single();

        mvc.perform(get("/api/notifications").with(as("someone-else"))).andExpect(jsonPath("$.items.length()").value(0));
        mvc.perform(post("/api/notifications/{id}/read", id).with(as("someone-else"))).andExpect(status().isNotFound());
        mvc.perform(post("/api/notifications/{id}/read", id).with(as(ana))).andExpect(status().isNoContent());
        mvc.perform(get("/api/notifications").with(as(ana))).andExpect(jsonPath("$.unread").value(0));
        mvc.perform(get("/api/notifications")).andExpect(status().isUnauthorized());
    }

    @Test
    void poisonMessagesGoToTheDeadLetterTopicWithoutBlockingTheQueue() throws Exception {
        kafka.send("atlas.transfers", "bad", "isto não é json").get();
        String ana = "ana-" + UUID.randomUUID();
        kafka.send("atlas.transfers", "k", event(UUID.randomUUID(), "TransferHeld", ana, null)).get();

        await().atMost(Duration.ofSeconds(30)).until(() -> count(ana) == 1);

        Properties props = new Properties();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, kafkaContainer.getBootstrapServers());
        props.put(ConsumerConfig.GROUP_ID_CONFIG, "dlt-" + UUID.randomUUID());
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        try (KafkaConsumer<String, String> consumer = new KafkaConsumer<>(props)) {
            consumer.subscribe(List.of("atlas.transfers-dlt"));
            List<String> dead = new java.util.ArrayList<>();
            await().atMost(Duration.ofSeconds(30)).until(() -> {
                consumer.poll(Duration.ofMillis(500)).forEach(r -> dead.add(r.value()));
                return dead.contains("isto não é json");
            });
        }
    }
}
