package pt.atlas.core.admin;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import pt.atlas.core.account.Account;
import pt.atlas.core.account.AccountRepository;
import pt.atlas.core.audit.AuditLog;
import pt.atlas.core.common.ApiException;
import pt.atlas.core.customer.CustomerRepository;
import pt.atlas.core.ledger.Reconciliation;
import pt.atlas.core.transfer.Transfer;
import pt.atlas.core.transfer.TransferController;
import pt.atlas.core.transfer.TransferController.TransferView;
import pt.atlas.core.transfer.TransferRepository;
import pt.atlas.core.transfer.TransferService;

/** Backoffice: fila de análise, contas, auditoria e reconciliação. Só para o papel BACKOFFICE. */
@RestController
@RequestMapping("/api/admin")
@Tag(name = "Backoffice")
public class AdminController {

    public record Overview(long customers, BigDecimal deposits, long transfersToday, long pendingReview,
                           boolean ledgerBalanced) {
    }

    public record AdminTransfer(TransferView transfer, String customer) {
    }

    public record AdminAccount(UUID id, String iban, String name, String kind, String status, BigDecimal balance,
                               String holder) {
    }

    public record Decision(@Size(max = 280) String note) {
    }

    public record Rejection(@NotBlank @Size(max = 280) String note) {
    }

    private final TransferService service;
    private final TransferRepository transfers;
    private final AccountRepository accounts;
    private final CustomerRepository customers;
    private final Reconciliation reconciliation;
    private final AuditLog audit;
    private final JdbcClient jdbc;

    public AdminController(TransferService service, TransferRepository transfers, AccountRepository accounts,
                           CustomerRepository customers, Reconciliation reconciliation, AuditLog audit,
                           JdbcClient jdbc) {
        this.service = service;
        this.transfers = transfers;
        this.accounts = accounts;
        this.customers = customers;
        this.reconciliation = reconciliation;
        this.audit = audit;
        this.jdbc = jdbc;
    }

    @GetMapping("/overview")
    public Overview overview() {
        BigDecimal deposits = jdbc.sql("SELECT coalesce(sum(balance), 0) FROM accounts WHERE kind <> 'SYSTEM'")
                .query(BigDecimal.class).single();
        long today = jdbc.sql("""
                SELECT count(*) FROM transfers
                WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Europe/Lisbon') AT TIME ZONE 'Europe/Lisbon'""")
                .query(Long.class).single();
        long pending = jdbc.sql("SELECT count(*) FROM transfers WHERE status = 'PENDING_REVIEW'")
                .query(Long.class).single();
        return new Overview(customers.count(), deposits, today, pending, reconciliation.run().balanced());
    }

    @GetMapping("/transfers")
    @Operation(summary = "Transferências por estado (por omissão, as que aguardam análise)")
    public List<AdminTransfer> transfers(@RequestParam(defaultValue = "PENDING_REVIEW") String status,
                                         @RequestParam(defaultValue = "50") int limit) {
        int n = Math.clamp(limit, 1, 200);
        List<Transfer> list = status.equals("ALL") ? transfers.recent(n) : transfers.byStatus(status, n);
        return list.stream().map(this::adminView).toList();
    }

    @PostMapping("/transfers/{id}/approve")
    public AdminTransfer approve(Authentication auth, @PathVariable UUID id) {
        return adminView(service.approve(id, auth.getName()));
    }

    @PostMapping("/transfers/{id}/reject")
    public AdminTransfer reject(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Rejection body) {
        return adminView(service.reject(id, auth.getName(), body.note()));
    }

    @GetMapping("/accounts")
    public List<AdminAccount> accounts() {
        Map<UUID, String> names = new java.util.HashMap<>();
        customers.findAll().forEach(c -> names.put(c.id(), c.fullName()));
        return accounts.allCustomerAccounts().stream()
                .map(a -> new AdminAccount(a.id(), a.iban(), a.name(), a.kind(), a.status(), a.balance(),
                        names.get(a.customerId())))
                .toList();
    }

    @PostMapping("/accounts/{id}/freeze")
    @Transactional
    public AdminAccount freeze(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Decision body) {
        return setStatus(auth, id, "FROZEN", "ACCOUNT_FROZEN", body.note());
    }

    @PostMapping("/accounts/{id}/unfreeze")
    @Transactional
    public AdminAccount unfreeze(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Decision body) {
        return setStatus(auth, id, "ACTIVE", "ACCOUNT_UNFROZEN", body.note());
    }

    @GetMapping("/audit")
    public List<AuditLog.Entry> audit(@RequestParam(defaultValue = "100") int limit) {
        return audit.latest(Math.clamp(limit, 1, 500));
    }

    @GetMapping("/reconciliation")
    @Operation(summary = "Verifica agora as invariantes do razão")
    public Reconciliation.Report reconcile() {
        return reconciliation.run();
    }

    private AdminAccount setStatus(Authentication auth, UUID id, String status, String action, String note) {
        Account a = accounts.lockForUpdate(List.of(id)).stream()
                .filter(x -> !x.isSystem())
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("Conta"));
        accounts.setStatus(a.id(), status);
        audit.record(auth.getName(), action, a.iban(), Map.of("note", note == null ? "" : note));
        Account updated = accounts.get(a.id());
        String holder = customers.findById(updated.customerId()).map(c -> c.fullName()).orElse(null);
        return new AdminAccount(updated.id(), updated.iban(), updated.name(), updated.kind(), updated.status(),
                updated.balance(), holder);
    }

    private AdminTransfer adminView(Transfer t) {
        String customer = customers.findById(t.customerId()).map(c -> c.fullName()).orElse("?");
        return new AdminTransfer(TransferController.view(t, accounts.get(t.sourceAccountId()).iban()), customer);
    }
}
