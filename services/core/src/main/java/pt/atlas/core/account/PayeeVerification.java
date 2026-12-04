package pt.atlas.core.account;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;

import pt.atlas.core.common.Iban;

/**
 * Verificação do beneficiário (Verification of Payee, obrigatória na UE desde outubro de 2025):
 * antes de transferir, o banco confirma se o nome indicado corresponde ao titular do IBAN.
 * Nesta demonstração só é possível verificar contas do próprio Atlas.
 */
@Component
public class PayeeVerification {

    public enum Match { MATCH, CLOSE_MATCH, NO_MATCH, NOT_AVAILABLE, INVALID_IBAN }

    public record Result(Match result, String suggestedName) {
    }

    private static final Set<String> PARTICLES = Set.of("da", "de", "do", "das", "dos", "e");

    private final AccountRepository accounts;
    private final pt.atlas.core.customer.CustomerRepository customers;

    public PayeeVerification(AccountRepository accounts, pt.atlas.core.customer.CustomerRepository customers) {
        this.accounts = accounts;
        this.customers = customers;
    }

    public Result verify(String iban, String name) {
        if (!Iban.isValid(iban)) {
            return new Result(Match.INVALID_IBAN, null);
        }
        var account = accounts.findByIban(iban).filter(a -> !a.isSystem());
        if (account.isEmpty()) {
            return new Result(Match.NOT_AVAILABLE, null);
        }
        String holder = customers.findById(account.get().customerId()).orElseThrow().fullName();
        return compare(holder, name);
    }

    static Result compare(String holder, String given) {
        List<String> a = tokens(holder);
        List<String> b = tokens(given);
        if (a.equals(b)) {
            return new Result(Match.MATCH, null);
        }
        // Primeiro e último nome iguais ("Ana Ribeiro" para "Ana Sofia Ribeiro") contam como quase igual.
        boolean close = !b.isEmpty() && a.getFirst().equals(b.getFirst()) && a.getLast().equals(b.getLast());
        return close ? new Result(Match.CLOSE_MATCH, holder) : new Result(Match.NO_MATCH, null);
    }

    static List<String> tokens(String name) {
        String plain = Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT);
        return Arrays.stream(plain.split("[^a-z]+"))
                .filter(t -> !t.isBlank() && !PARTICLES.contains(t))
                .collect(Collectors.toList());
    }
}
