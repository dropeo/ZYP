package pt.atlas.notifications;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import pt.atlas.notifications.common.ApiException;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    public record Notification(UUID id, String kind, String title, String body, UUID transferId,
                               OffsetDateTime createdAt, OffsetDateTime readAt) {
    }

    public record Inbox(long unread, List<Notification> items) {
    }

    private final JdbcClient jdbc;

    public NotificationController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public Inbox inbox(Authentication auth, @RequestParam(defaultValue = "20") int limit) {
        List<Notification> items = jdbc.sql("""
                SELECT id, kind, title, body, transfer_id, created_at, read_at FROM notifications
                WHERE username = ? ORDER BY created_at DESC LIMIT ?""")
                .params(auth.getName(), Math.clamp(limit, 1, 100))
                .query(Notification.class)
                .list();
        long unread = jdbc.sql("SELECT count(*) FROM notifications WHERE username = ? AND read_at IS NULL")
                .param(auth.getName()).query(Long.class).single();
        return new Inbox(unread, items);
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<Void> markRead(Authentication auth, @PathVariable UUID id) {
        int updated = jdbc.sql("UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE id = ? AND username = ?")
                .params(id, auth.getName())
                .update();
        if (updated == 0) {
            throw ApiException.notFound("Notificação");
        }
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all")
    public ResponseEntity<Void> markAllRead(Authentication auth) {
        jdbc.sql("UPDATE notifications SET read_at = now() WHERE username = ? AND read_at IS NULL")
                .param(auth.getName())
                .update();
        return ResponseEntity.noContent().build();
    }
}
