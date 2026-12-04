package pt.atlas.core.transfer;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import pt.atlas.core.account.Account;
import pt.atlas.core.account.AccountRepository;
import pt.atlas.core.audit.AuditLog;
import pt.atlas.core.common.ApiException;
import pt.atlas.core.common.Iban;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.customer.CustomerRepository;
import pt.atlas.core.ledger.LedgerService;
import pt.atlas.core.ledger.LedgerService.Leg;
import pt.atlas.core.outbox.Outbox;
import pt.atlas.core.transfer.risk.RiskEngine;
import pt.atlas.core.transfer.risk.RiskEngine.Decision;
import pt.atlas.core.transfer.risk.RiskEngine.Reason;

@Service
public class TransferService {

    public static final String SEPA_CLEARING = "SEPA_CLEARING";
    static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

    public record Request(UUID sourceAccountId, String destinationIban, String beneficiaryName,
                          BigDecimal amount, String description) {
    }

    public record Result(Transfer transfer, boolean replayed) {
    }

    private record IdempotencyRecord(String requestHash, UUID transferId) {
    }

    private final JdbcClient jdbc;
    private final AccountRepository accounts;
    private final CustomerRepository customers;
    private final TransferRepository transfers;
    private final LedgerService ledger;
    private final RiskEngine risk;
    private final Outbox outbox;
    private final AuditLog audit;
    private final Clock clock;
    private final MeterRegistry metrics;

    public TransferService(JdbcClient jdbc, AccountRepository accounts, CustomerRepository customers,
                           TransferRepository transfers, LedgerService ledger, RiskEngine risk, Outbox outbox,
                           AuditLog audit, Clock clock, MeterRegistry metrics) {
        this.jdbc = jdbc;
        this.accounts = accounts;
        this.customers = customers;
        this.transfers = transfers;
        this.ledger = ledger;
        this.risk = risk;
        this.outbox = outbox;
        this.audit = audit;
        this.clock = clock;
        this.metrics = metrics;
    }

    /**
     * Cria uma transferência. A chave de idempotência garante que um pedido repetido (duplo clique,
     * nova tentativa depois de um timeout) devolve a transferência original em vez de pagar duas vezes.
     */
    @Transactional
    public Result create(Customer customer, Request req, String idempotencyKey) {
        String destinationIban = Iban.normalize(req.destinationIban());
        BigDecimal amount = req.amount().setScale(2);
        String hash = hash(req.sourceAccountId(), destinationIban, req.beneficiaryName(), amount, req.description());

        // Se outra transação estiver a usar a mesma chave, o Postgres espera que ela termine.
        int claimed = jdbc.sql("""
                INSERT INTO idempotency_keys (customer_id, key, request_hash) VALUES (?, ?, ?)
                ON CONFLICT DO NOTHING""")
                .params(customer.id(), idempotencyKey, hash)
                .update();
        if (claimed == 0) {
            IdempotencyRecord previous = jdbc.sql(
                            "SELECT request_hash, transfer_id FROM idempotency_keys WHERE customer_id = ? AND key = ?")
                    .params(customer.id(), idempotencyKey)
                    .query(IdempotencyRecord.class)
                    .single();
            if (!previous.requestHash().equals(hash)) {
                throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED",
                        "Esta chave de idempotência já foi usada noutro pedido");
            }
            return new Result(transfers.find(previous.transferId()).orElseThrow(), true);
        }

        if (!Iban.isValid(destinationIban)) {
            throw ApiException.unprocessable("INVALID_IBAN", "O IBAN de destino não é válido");
        }
        Account source = accounts.findOwned(req.sourceAccountId(), customer.id())
                .orElseThrow(() -> ApiException.notFound("Conta"));
        if (source.iban().equals(destinationIban)) {
            throw ApiException.unprocessable("SAME_ACCOUNT", "A conta de origem e a de destino são a mesma");
        }
        Optional<Account> internal = accounts.findByIban(destinationIban);
        Account destination = internal.orElseGet(() -> accounts.system(SEPA_CLEARING));
        if (destination.isSystem() && internal.isPresent()) {
            throw ApiException.unprocessable("INVALID_DESTINATION", "Não é possível transferir para esta conta");
        }

        Map<UUID, Account> locked = lock(source.id(), destination.id());
        source = locked.get(source.id());
        destination = locked.get(destination.id());
        if (!source.active()) {
            throw ApiException.unprocessable("ACCOUNT_FROZEN", "A conta de origem está bloqueada");
        }
        if (!destination.active()) {
            throw ApiException.unprocessable("DESTINATION_UNAVAILABLE", "A conta de destino não pode receber transferências");
        }
        if (!source.canPay(amount)) {
            throw ApiException.unprocessable("INSUFFICIENT_FUNDS", "Saldo insuficiente");
        }

        boolean ownAccounts = customer.id().equals(destination.customerId());
        OffsetDateTime now = OffsetDateTime.now(clock);
        RiskEngine.Assessment assessment = risk.assess(new RiskEngine.Context(
                amount,
                ownAccounts,
                transfers.sentSince(customer.id(), LocalDate.now(clock.withZone(LISBON)).atStartOfDay(LISBON).toInstant()),
                transfers.countSince(customer.id(), clock.instant().minus(risk.limits().velocityWindow())),
                transfers.hasCompletedTransferTo(customer.id(), destinationIban)));

        String status = switch (assessment.decision()) {
            case APPROVE -> Transfer.COMPLETED;
            case REVIEW -> Transfer.PENDING_REVIEW;
            case REJECT -> Transfer.REJECTED;
        };
        UUID entryId = status.equals(Transfer.COMPLETED)
                ? book(source, destination, amount, req.beneficiaryName(), customer.fullName(), req.description())
                : null;

        Transfer transfer = new Transfer(UUID.randomUUID(), customer.id(), source.id(), destinationIban,
                internal.map(Account::id).orElse(null), req.beneficiaryName().strip(), amount,
                req.description().strip(), status, assessment.reasons().stream().map(Enum::name).toList(),
                entryId, now, null, null, null);
        transfers.insert(transfer);
        jdbc.sql("UPDATE idempotency_keys SET transfer_id = ? WHERE customer_id = ? AND key = ?")
                .params(transfer.id(), customer.id(), idempotencyKey)
                .update();

        publish(transfer, source, destination, customer);
        audit.record(customer.username(), "TRANSFER_CREATED", transfer.id().toString(), Map.of(
                "amount", amount.toPlainString(), "status", status, "destination", destinationIban,
                "reasons", transfer.riskReasons()));
        countAfterCommit(status, amount);
        return new Result(transfer, false);
    }

    /** Aprovação manual de uma transferência retida. Volta a validar saldo e estado das contas. */
    @Transactional
    public Transfer approve(UUID id, String staff) {
        Transfer t = transfers.lockPending(id)
                .orElseThrow(() -> ApiException.conflict("NOT_PENDING", "A transferência não está pendente de análise"));
        Account sourceRef = accounts.get(t.sourceAccountId());
        Account destRef = t.destinationAccountId() != null ? accounts.get(t.destinationAccountId()) : accounts.system(SEPA_CLEARING);
        Map<UUID, Account> locked = lock(sourceRef.id(), destRef.id());
        Account source = locked.get(sourceRef.id());
        Account destination = locked.get(destRef.id());
        Customer customer = customers.findById(t.customerId()).orElseThrow();

        Reason failure = !source.active() ? Reason.ACCOUNT_FROZEN_AT_REVIEW
                : !source.canPay(t.amount()) ? Reason.INSUFFICIENT_FUNDS_AT_REVIEW : null;
        if (failure != null) {
            transfers.decide(id, Transfer.REJECTED, null, staff, failure.label(), append(t.riskReasons(), failure));
        } else {
            UUID entryId = book(source, destination, t.amount(), t.beneficiaryName(), customer.fullName(), t.description());
            transfers.decide(id, Transfer.COMPLETED, entryId, staff, null, t.riskReasons());
        }
        Transfer decided = transfers.find(id).orElseThrow();
        publish(decided, source, destination, customer);
        audit.record(staff, failure == null ? "TRANSFER_APPROVED" : "TRANSFER_REJECTED", id.toString(),
                failure == null ? Map.of() : Map.of("reason", failure.name()));
        countAfterCommit(decided.status(), decided.amount());
        return decided;
    }

    @Transactional
    public Transfer reject(UUID id, String staff, String note) {
        Transfer t = transfers.lockPending(id)
                .orElseThrow(() -> ApiException.conflict("NOT_PENDING", "A transferência não está pendente de análise"));
        transfers.decide(id, Transfer.REJECTED, null, staff, note, append(t.riskReasons(), Reason.REJECTED_BY_REVIEWER));
        Transfer decided = transfers.find(id).orElseThrow();
        Account source = accounts.get(t.sourceAccountId());
        Account destination = t.destinationAccountId() != null ? accounts.get(t.destinationAccountId()) : accounts.system(SEPA_CLEARING);
        publish(decided, source, destination, customers.findById(t.customerId()).orElseThrow());
        audit.record(staff, "TRANSFER_REJECTED", id.toString(), Map.of("note", note == null ? "" : note));
        countAfterCommit(Transfer.REJECTED, t.amount());
        return decided;
    }

    private UUID book(Account source, Account destination, BigDecimal amount, String beneficiary,
                      String payer, String description) {
        String kind = destination.isSystem() ? "SEPA_OUT" : "TRANSFER";
        return ledger.post(kind, description.strip(), clock.instant(), List.of(
                new Leg(source.id(), amount.negate(), beneficiary.strip()),
                new Leg(destination.id(), amount, payer)));
    }

    private Map<UUID, Account> lock(UUID a, UUID b) {
        return accounts.lockForUpdate(List.of(a, b)).stream()
                .collect(Collectors.toMap(Account::id, x -> x));
    }

    private void publish(Transfer t, Account source, Account destination, Customer customer) {
        String type = switch (t.status()) {
            case Transfer.COMPLETED -> "TransferCompleted";
            case Transfer.PENDING_REVIEW -> "TransferHeld";
            default -> "TransferRejected";
        };
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("transferId", t.id().toString());
        data.put("status", t.status());
        data.put("amount", t.amount().toPlainString());
        data.put("currency", "EUR");
        data.put("sourceIban", source.iban());
        data.put("sourceCustomer", customer.username());
        data.put("sourceName", customer.fullName());
        data.put("destinationIban", t.destinationIban());
        data.put("destinationCustomer", destination.isSystem() ? null
                : customers.findById(destination.customerId()).map(Customer::username).orElse(null));
        data.put("beneficiaryName", t.beneficiaryName());
        data.put("description", t.description());
        data.put("reasons", t.riskReasons());
        outbox.record(Outbox.TRANSFERS_TOPIC, t.id().toString(), type, data);
    }

    private void countAfterCommit(String status, BigDecimal amount) {
        Runnable count = () -> {
            Counter.builder("atlas.transfers").tag("status", status)
                    .description("Transferências por estado final").register(metrics).increment();
            DistributionSummary.builder("atlas.transfer.amount").baseUnit("euros").tag("status", status)
                    .register(metrics).record(amount.doubleValue());
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    count.run();
                }
            });
        } else {
            count.run();
        }
    }

    private static List<String> append(List<String> reasons, Reason reason) {
        return java.util.stream.Stream.concat(reasons.stream(), java.util.stream.Stream.of(reason.name())).toList();
    }

    private static String hash(Object... parts) {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            String joined = java.util.Arrays.stream(parts).map(p -> p == null ? "" : p.toString().strip())
                    .collect(Collectors.joining("\u0000"));
            return HexFormat.of().formatHex(sha.digest(joined.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static HttpStatus statusFor(Result r) {
        return r.replayed() ? HttpStatus.OK : HttpStatus.CREATED;
    }
}
