package pt.atlas.core.account;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import pt.atlas.core.audit.AuditLog;
import pt.atlas.core.common.ApiException;
import pt.atlas.core.customer.Customer;
import pt.atlas.core.customer.CustomerRepository;

@RestController
@RequestMapping("/api")
@Tag(name = "Contas")
public class AccountController {

    public record AccountView(UUID id, String iban, String name, String kind, String status, BigDecimal balance,
                             String currency) {
        static AccountView of(Account a) {
            return new AccountView(a.id(), a.iban(), a.name(), a.kind(), a.status(), a.balance(), a.currency());
        }
    }

    public record Me(String username, String fullName, BigDecimal totalBalance, List<AccountView> accounts) {
    }

    public record VerifyPayee(@NotBlank @Size(max = 42) String iban, @NotBlank @Size(max = 140) String name) {
    }

    private final CustomerRepository customers;
    private final AccountRepository accounts;
    private final AccountQueries queries;
    private final PayeeVerification payees;
    private final StatementPdf statements;
    private final AuditLog audit;
    private final Clock clock;

    public AccountController(CustomerRepository customers, AccountRepository accounts, AccountQueries queries,
                             PayeeVerification payees, StatementPdf statements, AuditLog audit, Clock clock) {
        this.customers = customers;
        this.accounts = accounts;
        this.queries = queries;
        this.payees = payees;
        this.statements = statements;
        this.audit = audit;
        this.clock = clock;
    }

    @GetMapping("/me")
    @Operation(summary = "Cliente autenticado e as suas contas")
    public Me me(Authentication auth) {
        Customer c = customers.current(auth);
        List<AccountView> list = accounts.forCustomer(c.id()).stream().map(AccountView::of).toList();
        BigDecimal total = list.stream().map(AccountView::balance).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new Me(c.username(), c.fullName(), total, list);
    }

    @GetMapping("/me/summary")
    @Operation(summary = "Entradas e saídas por mês, sem contar movimentos entre contas próprias")
    public List<AccountQueries.MonthTotals> summary(Authentication auth,
                                                    @RequestParam(defaultValue = "6") int months) {
        Customer c = customers.current(auth);
        int span = Math.clamp(months, 1, 24);
        var since = YearMonth.now(clock.withZone(ZoneId.of("Europe/Lisbon"))).minusMonths(span - 1L)
                .atDay(1).atStartOfDay(ZoneId.of("Europe/Lisbon")).toInstant();
        return queries.monthly(c.id(), since);
    }

    @GetMapping("/accounts/{id}/movements")
    @Operation(summary = "Movimentos de uma conta, do mais recente para o mais antigo")
    public List<AccountQueries.Movement> movements(Authentication auth, @PathVariable UUID id,
                                                   @RequestParam(defaultValue = "0") int page,
                                                   @RequestParam(defaultValue = "25") int size) {
        Account a = owned(auth, id);
        int limit = Math.clamp(size, 1, 100);
        return queries.movements(a.id(), limit, Math.max(page, 0) * limit);
    }

    @GetMapping(value = "/accounts/{id}/statement", produces = MediaType.APPLICATION_PDF_VALUE)
    @Operation(summary = "Extrato mensal em PDF (mês no formato AAAA-MM)")
    public ResponseEntity<byte[]> statement(Authentication auth, @PathVariable UUID id, @RequestParam String month) {
        Customer c = customers.current(auth);
        Account a = accounts.findOwned(id, c.id()).orElseThrow(() -> ApiException.notFound("Conta"));
        YearMonth ym;
        try {
            ym = YearMonth.parse(month);
        } catch (DateTimeParseException e) {
            throw ApiException.unprocessable("INVALID_MONTH", "Mês inválido, use AAAA-MM");
        }
        byte[] pdf = statements.render(c, a, ym);
        audit.record(c.username(), "STATEMENT_DOWNLOADED", a.iban(), Map.of("month", month));
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename("extrato-atlas-" + ym + ".pdf").build().toString())
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }

    @PostMapping("/payees/verify")
    @Operation(summary = "Confirma se o nome do beneficiário corresponde ao titular do IBAN")
    public PayeeVerification.Result verify(Authentication auth, @Valid @RequestBody VerifyPayee body) {
        customers.current(auth);
        return payees.verify(body.iban(), body.name());
    }

    private Account owned(Authentication auth, UUID id) {
        Customer c = customers.current(auth);
        return accounts.findOwned(id, c.id()).orElseThrow(() -> ApiException.notFound("Conta"));
    }
}
