package pt.atlas.core.transfer;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import pt.atlas.core.account.AccountRepository;
import pt.atlas.core.common.ApiException;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.customer.CustomerRepository;
import pt.atlas.core.transfer.risk.RiskEngine;

@RestController
@RequestMapping("/api/transfers")
@Tag(name = "Transferências")
public class TransferController {

    public record CreateTransfer(
            @NotNull UUID sourceAccountId,
            @NotBlank @Size(max = 42) String destinationIban,
            @NotBlank @Size(max = 70) String beneficiaryName,
            @NotNull @DecimalMin("0.01") @DecimalMax("1000000.00") @Digits(integer = 7, fraction = 2) BigDecimal amount,
            @NotBlank @Size(max = 140) String description) {
    }

    public record Reason(String code, String label) {
    }

    public record TransferView(UUID id, String sourceIban, String destinationIban, String beneficiaryName,
                               BigDecimal amount, String description, String status, List<Reason> reasons,
                               OffsetDateTime createdAt, OffsetDateTime decidedAt, String decisionNote) {
    }

    private final TransferService service;
    private final TransferRepository transfers;
    private final CustomerRepository customers;
    private final AccountRepository accounts;

    public TransferController(TransferService service, TransferRepository transfers, CustomerRepository customers,
                              AccountRepository accounts) {
        this.service = service;
        this.transfers = transfers;
        this.customers = customers;
        this.accounts = accounts;
    }

    @PostMapping
    @Operation(summary = "Cria uma transferência",
            description = "O cabeçalho Idempotency-Key é obrigatório. Repetir o pedido com a mesma chave devolve "
                    + "a transferência original (200) em vez de criar outra.")
    public ResponseEntity<TransferView> create(Authentication auth,
                                               @RequestHeader("Idempotency-Key") String key,
                                               @Valid @RequestBody CreateTransfer body) {
        if (!key.matches("[A-Za-z0-9_-]{8,100}")) {
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "INVALID_IDEMPOTENCY_KEY",
                    "Idempotency-Key deve ter entre 8 e 100 caracteres alfanuméricos");
        }
        Customer customer = customers.current(auth);
        TransferService.Result result = service.create(customer, new TransferService.Request(
                body.sourceAccountId(), body.destinationIban(), body.beneficiaryName(), body.amount(),
                body.description()), key);
        return ResponseEntity.status(TransferService.statusFor(result))
                .header("Idempotent-Replayed", String.valueOf(result.replayed()))
                .body(view(result.transfer()));
    }

    @GetMapping
    @Operation(summary = "Transferências do cliente, das mais recentes para as mais antigas")
    public List<TransferView> list(Authentication auth, @RequestParam(defaultValue = "20") int limit) {
        Customer c = customers.current(auth);
        return transfers.forCustomer(c.id(), Math.clamp(limit, 1, 100)).stream().map(this::view).toList();
    }

    @GetMapping("/{id}")
    public TransferView get(Authentication auth, @PathVariable UUID id) {
        Customer c = customers.current(auth);
        return transfers.findOwned(id, c.id()).map(this::view).orElseThrow(() -> ApiException.notFound("Transferência"));
    }

    TransferView view(Transfer t) {
        return view(t, accounts.get(t.sourceAccountId()).iban());
    }

    public static TransferView view(Transfer t, String sourceIban) {
        List<Reason> reasons = t.riskReasons().stream()
                .map(code -> new Reason(code, RiskEngine.Reason.valueOf(code).label()))
                .toList();
        return new TransferView(t.id(), sourceIban, t.destinationIban(), t.beneficiaryName(), t.amount(),
                t.description(), t.status(), reasons, t.createdAt(), t.decidedAt(), t.decisionNote());
    }
}
