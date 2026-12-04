package pt.atlas.core.audit;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Registo de auditoria só de escrita (a base de dados recusa UPDATE e DELETE). */
@Component
public class AuditLog {

    public record Entry(long id, OffsetDateTime at, String actor, String action, String target, String details) {
    }

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public AuditLog(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public void record(String actor, String action, String target, Map<String, ?> details) {
        jdbc.sql("INSERT INTO audit_log (actor, action, target, details) VALUES (?, ?, ?, CAST(? AS jsonb))")
                .params(actor, action, target, json.writeValueAsString(details))
                .update();
    }

    public List<Entry> latest(int limit) {
        return jdbc.sql("SELECT id, at, actor, action, target, details::text AS details FROM audit_log ORDER BY id DESC LIMIT ?")
                .param(limit)
                .query(Entry.class)
                .list();
    }
}
