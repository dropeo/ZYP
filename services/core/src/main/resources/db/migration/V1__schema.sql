-- Clientes do banco. O username liga o cliente ao utilizador no Keycloak.
CREATE TABLE customers (
    id         uuid PRIMARY KEY,
    username   text        NOT NULL UNIQUE,
    full_name  text        NOT NULL,
    nif        char(9)     NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Contas de clientes e contas internas do banco (compensação SEPA, rede de cartões, caixa).
-- O saldo é uma cópia materializada da soma dos movimentos, atualizada na mesma transação.
CREATE TABLE accounts (
    id             uuid PRIMARY KEY,
    customer_id    uuid REFERENCES customers (id),
    code           text UNIQUE,
    iban           varchar(34)    NOT NULL UNIQUE,
    name           text           NOT NULL,
    kind           text           NOT NULL CHECK (kind IN ('CURRENT', 'SAVINGS', 'SYSTEM')),
    status         text           NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN')),
    currency       char(3)        NOT NULL DEFAULT 'EUR',
    balance        numeric(19, 2) NOT NULL DEFAULT 0,
    allow_negative boolean        NOT NULL DEFAULT false,
    created_at     timestamptz    NOT NULL DEFAULT now(),
    CONSTRAINT balance_not_negative CHECK (allow_negative OR balance >= 0),
    CONSTRAINT system_accounts_have_no_owner CHECK ((kind = 'SYSTEM') = (customer_id IS NULL))
);
CREATE INDEX accounts_customer ON accounts (customer_id);

-- Razão em partidas dobradas: cada lançamento tem dois ou mais movimentos que somam zero.
CREATE TABLE journal_entries (
    id          uuid PRIMARY KEY,
    kind        text        NOT NULL,
    description text        NOT NULL,
    booked_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE postings (
    id            bigserial PRIMARY KEY,
    entry_id      uuid           NOT NULL REFERENCES journal_entries (id),
    account_id    uuid           NOT NULL REFERENCES accounts (id),
    amount        numeric(19, 2) NOT NULL CHECK (amount <> 0),
    balance_after numeric(19, 2) NOT NULL,
    counterparty  text
);
CREATE INDEX postings_account ON postings (account_id, id DESC);
CREATE INDEX postings_entry ON postings (entry_id);

-- Verificado no commit: um lançamento que não some zero faz falhar a transação inteira.
CREATE FUNCTION check_entry_balanced() RETURNS trigger AS
$$
BEGIN
    IF (SELECT sum(amount) FROM postings WHERE entry_id = NEW.entry_id) <> 0 THEN
        RAISE EXCEPTION 'journal entry % is not balanced', NEW.entry_id;
    END IF;
    RETURN NULL;
END
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER postings_balanced
    AFTER INSERT ON postings
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_entry_balanced();

-- Movimentos, lançamentos e auditoria nunca se alteram nem se apagam: corrige-se com um novo lançamento.
CREATE FUNCTION forbid_change() RETURNS trigger AS
$$
BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER journal_entries_append_only
    BEFORE UPDATE OR DELETE ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER postings_append_only
    BEFORE UPDATE OR DELETE ON postings
    FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE transfers (
    id                     uuid PRIMARY KEY,
    customer_id            uuid           NOT NULL REFERENCES customers (id),
    source_account_id      uuid           NOT NULL REFERENCES accounts (id),
    destination_iban       varchar(34)    NOT NULL,
    destination_account_id uuid REFERENCES accounts (id),
    beneficiary_name       text           NOT NULL,
    amount                 numeric(19, 2) NOT NULL CHECK (amount > 0),
    description            text           NOT NULL,
    status                 text           NOT NULL CHECK (status IN ('COMPLETED', 'PENDING_REVIEW', 'REJECTED')),
    risk_reasons           text[]         NOT NULL DEFAULT '{}',
    entry_id               uuid REFERENCES journal_entries (id),
    created_at             timestamptz    NOT NULL DEFAULT now(),
    decided_at             timestamptz,
    decided_by             text,
    decision_note          text
);
CREATE INDEX transfers_customer ON transfers (customer_id, created_at DESC);
CREATE INDEX transfers_pending ON transfers (created_at) WHERE status = 'PENDING_REVIEW';

-- Um pedido repetido com a mesma chave devolve a transferência original em vez de criar outra.
CREATE TABLE idempotency_keys (
    customer_id  uuid        NOT NULL REFERENCES customers (id),
    key          text        NOT NULL,
    request_hash text        NOT NULL,
    transfer_id  uuid REFERENCES transfers (id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (customer_id, key)
);

-- Transactional outbox: o evento é gravado na mesma transação que o dinheiro e publicado depois no Kafka.
CREATE TABLE outbox (
    id           uuid PRIMARY KEY,
    topic        text        NOT NULL,
    event_key    text        NOT NULL,
    payload      jsonb       NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (created_at) WHERE published_at IS NULL;

CREATE TABLE audit_log (
    id      bigserial PRIMARY KEY,
    at      timestamptz NOT NULL DEFAULT now(),
    actor   text        NOT NULL,
    action  text        NOT NULL,
    target  text,
    details jsonb       NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_log_at ON audit_log (at DESC);

CREATE TRIGGER audit_log_append_only
    BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION forbid_change();
