CREATE TABLE notifications (
    id          uuid PRIMARY KEY,
    username    text        NOT NULL,
    kind        text        NOT NULL,
    title       text        NOT NULL,
    body        text        NOT NULL,
    transfer_id uuid,
    created_at  timestamptz NOT NULL DEFAULT now(),
    read_at     timestamptz
);
CREATE INDEX notifications_user ON notifications (username, created_at DESC);

-- Entrega "pelo menos uma vez" do Kafka: guardamos os eventos já tratados para ignorar repetições.
CREATE TABLE processed_events (
    event_id     uuid PRIMARY KEY,
    processed_at timestamptz NOT NULL DEFAULT now()
);
