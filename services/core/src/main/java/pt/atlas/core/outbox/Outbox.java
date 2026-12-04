package pt.atlas.core.outbox;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Grava eventos na mesma transação que a operação de negócio. Ou ficam os dois, ou nenhum. */
@Component
public class Outbox {

    public static final String TRANSFERS_TOPIC = "atlas.transfers";

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public Outbox(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public UUID record(String topic, String key, String type, Map<String, Object> data) {
        UUID eventId = UUID.randomUUID();
        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("eventId", eventId.toString());
        envelope.put("type", type);
        envelope.put("occurredAt", Instant.now().toString());
        envelope.put("data", data);
        jdbc.sql("INSERT INTO outbox (id, topic, event_key, payload) VALUES (?, ?, ?, CAST(? AS jsonb))")
                .params(eventId, topic, key, json.writeValueAsString(envelope))
                .update();
        return eventId;
    }
}
