package pt.atlas.notifications;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.Locale;
import java.util.UUID;

import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Transforma eventos de transferências em notificações para quem envia e para quem recebe. */
@Component
public class TransferEvents {

    private static final Logger log = LoggerFactory.getLogger(TransferEvents.class);
    private static final Locale PT = Locale.forLanguageTag("pt-PT");

    private final JdbcClient jdbc;
    private final JsonMapper json;
    private final MeterRegistry metrics;

    public TransferEvents(JdbcClient jdbc, JsonMapper json, MeterRegistry metrics) {
        this.jdbc = jdbc;
        this.json = json;
        this.metrics = metrics;
    }

    @KafkaListener(topics = "atlas.transfers")
    @Transactional
    public void onEvent(String payload) {
        JsonNode event;
        try {
            event = json.readTree(payload);
        } catch (JacksonException e) {
            throw new IllegalArgumentException("mensagem que não é JSON", e);
        }
        UUID eventId = uuid(event.path("eventId"));
        int fresh = jdbc.sql("INSERT INTO processed_events (event_id) VALUES (?) ON CONFLICT DO NOTHING")
                .param(eventId)
                .update();
        if (fresh == 0) {
            log.debug("Evento {} já tratado, ignorado", eventId);
            return;
        }

        JsonNode d = event.path("data");
        UUID transferId = uuid(d.path("transferId"));
        String amount = eur(new BigDecimal(d.path("amount").asString("0")));
        String sender = d.path("sourceCustomer").asString(null);
        String receiver = d.path("destinationCustomer").asString(null);
        String beneficiary = d.path("beneficiaryName").asString("");
        String description = d.path("description").asString("");

        switch (event.path("type").asString("")) {
            case "TransferCompleted" -> {
                notify(sender, "SENT", "Transferência enviada",
                        "%s para %s · %s".formatted(amount, beneficiary, description), transferId);
                if (receiver != null && !receiver.equals(sender)) {
                    notify(receiver, "RECEIVED", "Recebeu " + amount,
                            "De %s · %s".formatted(d.path("sourceName").asString(""), description), transferId);
                }
            }
            case "TransferHeld" -> notify(sender, "HELD", "Transferência em análise",
                    "%s para %s aguarda validação da equipa de segurança.".formatted(amount, beneficiary), transferId);
            case "TransferRejected" -> notify(sender, "REJECTED", "Transferência não efetuada",
                    "%s para %s foi recusada. O dinheiro não saiu da sua conta.".formatted(amount, beneficiary),
                    transferId);
            default -> log.info("Tipo de evento desconhecido ignorado: {}", event.path("type"));
        }
    }

    private void notify(String username, String kind, String title, String body, UUID transferId) {
        if (username == null) {
            return;
        }
        jdbc.sql("INSERT INTO notifications (id, username, kind, title, body, transfer_id) VALUES (?, ?, ?, ?, ?, ?)")
                .params(UUID.randomUUID(), username, kind, title, body, transferId)
                .update();
        metrics.counter("atlas.notifications", "kind", kind).increment();
    }

    private static UUID uuid(JsonNode node) {
        try {
            return UUID.fromString(node.asString(""));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("evento sem identificador válido", e);
        }
    }

    static String eur(BigDecimal value) {
        return NumberFormat.getCurrencyInstance(PT).format(value);
    }
}
