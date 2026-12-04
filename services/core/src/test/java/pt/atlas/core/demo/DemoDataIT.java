package pt.atlas.core.demo;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

import pt.atlas.core.ledger.Reconciliation;

/** Arranque com dados de demonstração numa base de dados própria, vazia. */
@SpringBootTest(properties = {"atlas.demo-data=true", "atlas.reconciliation.interval=1h"})
@Import(DemoDataIT.FreshDatabase.class)
class DemoDataIT {

    @TestConfiguration(proxyBeanMethods = false)
    static class FreshDatabase {
        @Bean
        @ServiceConnection
        PostgreSQLContainer demoPostgres() {
            return new PostgreSQLContainer("postgres:18-alpine");
        }

        @Bean
        @ServiceConnection
        KafkaContainer demoKafka() {
            return new KafkaContainer("apache/kafka:4.4.0");
        }
    }

    @Autowired
    JdbcClient jdbc;
    @Autowired
    Reconciliation reconciliation;
    @Autowired
    DemoData demo;

    @Test
    void seedsAConsistentBankWithHistory() {
        assertThat(jdbc.sql("SELECT count(*) FROM customers").query(Long.class).single()).isEqualTo(3);
        assertThat(jdbc.sql("SELECT count(*) FROM postings").query(Long.class).single()).isGreaterThan(500);
        long months = jdbc.sql("""
                SELECT count(DISTINCT date_trunc('month', booked_at AT TIME ZONE 'Europe/Lisbon')) FROM journal_entries""")
                .query(Long.class).single();
        assertThat(months).isBetween(6L, 7L); // depósitos de abertura no mês anterior + 6 meses
        assertThat(jdbc.sql("SELECT min(balance) FROM accounts WHERE kind <> 'SYSTEM'").query(BigDecimal.class).single())
                .isPositive();
        assertThat(jdbc.sql("SELECT status FROM transfers WHERE beneficiary_name = 'Autohaus Weber GmbH'")
                .query(String.class).single()).isEqualTo("PENDING_REVIEW");

        Reconciliation.Report report = reconciliation.run();
        assertThat(report.balanced()).as(report.toString()).isTrue();
    }

    @Test
    void runningAgainDoesNothing() throws Exception {
        long before = jdbc.sql("SELECT count(*) FROM postings").query(Long.class).single();
        demo.run(null);
        assertThat(jdbc.sql("SELECT count(*) FROM postings").query(Long.class).single()).isEqualTo(before);
    }
}
