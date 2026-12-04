package pt.atlas.core.outbox;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Publica no Kafka os eventos pendentes do outbox. Entrega pelo menos uma vez: se o Kafka falhar,
 * a transação é revertida e os eventos voltam a ser enviados na próxima ronda. Os consumidores
 * descartam duplicados pelo eventId. SKIP LOCKED permite correr várias réplicas deste serviço.
 */
@Component
@ConditionalOnProperty(name = "atlas.outbox.enabled", havingValue = "true", matchIfMissing = true)
public class OutboxPublisher {

    private static final Logger log = LoggerFactory.getLogger(OutboxPublisher.class);

    record Pending(UUID id, String topic, String eventKey, String payload) {
    }

    private final JdbcClient jdbc;
    private final KafkaTemplate<String, String> kafka;

    public OutboxPublisher(JdbcClient jdbc, KafkaTemplate<String, String> kafka) {
        this.jdbc = jdbc;
        this.kafka = kafka;
    }

    @Scheduled(fixedDelayString = "${atlas.outbox.poll-interval:500ms}")
    @Transactional
    public void publishPending() {
        List<Pending> batch = jdbc.sql("""
                SELECT id, topic, event_key, payload::text AS payload
                FROM outbox WHERE published_at IS NULL
                ORDER BY created_at
                LIMIT 100
                FOR UPDATE SKIP LOCKED""")
                .query(Pending.class)
                .list();
        if (batch.isEmpty()) {
            return;
        }
        try {
            for (Pending event : batch) {
                kafka.send(event.topic(), event.eventKey(), event.payload()).get(10, TimeUnit.SECONDS);
            }
        } catch (Exception e) {
            log.warn("Falha ao publicar {} eventos; nova tentativa na próxima ronda: {}", batch.size(), e.toString());
            throw new IllegalStateException("publicação do outbox falhou", e);
        }
        jdbc.sql("UPDATE outbox SET published_at = now() WHERE id IN (:ids)")
                .param("ids", batch.stream().map(Pending::id).toList())
                .update();
        log.debug("Publicados {} eventos", batch.size());
    }
}
