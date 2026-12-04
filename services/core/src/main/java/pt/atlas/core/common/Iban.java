package pt.atlas.core.common;

import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Validação ISO 13616 (mod 97) e geração de IBAN portugueses. */
public final class Iban {

    private static final Map<String, Integer> LENGTHS = Map.ofEntries(
            Map.entry("PT", 25), Map.entry("ES", 24), Map.entry("FR", 27), Map.entry("DE", 22),
            Map.entry("IT", 27), Map.entry("NL", 18), Map.entry("BE", 16), Map.entry("IE", 22),
            Map.entry("LU", 20), Map.entry("AT", 20), Map.entry("CH", 21), Map.entry("GB", 22));

    private static final Pattern SHAPE = Pattern.compile("[A-Z]{2}[0-9]{2}[A-Z0-9]+");
    private static final Pattern PT_BBAN = Pattern.compile("[0-9]{21}");

    private Iban() {
    }

    public static String normalize(String raw) {
        return raw == null ? "" : raw.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
    }

    public static boolean isValid(String raw) {
        String iban = normalize(raw);
        if (!SHAPE.matcher(iban).matches()) {
            return false;
        }
        String country = iban.substring(0, 2);
        Integer length = LENGTHS.get(country);
        if (length == null || iban.length() != length) {
            return false;
        }
        if (country.equals("PT") && !PT_BBAN.matcher(iban.substring(4)).matches()) {
            return false;
        }
        return mod97(iban.substring(4) + iban.substring(0, 4)) == 1;
    }

    /**
     * Gera um IBAN português a partir do código do banco (4), balcão (4) e número de conta (11).
     * Calcula os dígitos de controlo do NIB e depois os do IBAN.
     */
    public static String portuguese(String bank, String branch, String account) {
        String base = bank + branch + account;
        if (!base.matches("[0-9]{19}")) {
            throw new IllegalArgumentException("banco, balcão e conta devem ter 4, 4 e 11 dígitos");
        }
        String nib = base + "%02d".formatted(98 - mod97(base + "00"));
        return "PT" + "%02d".formatted(98 - mod97(nib + "PT00")) + nib;
    }

    /** Agrupa em blocos de quatro, como aparece num extrato. */
    public static String format(String raw) {
        return normalize(raw).replaceAll("(.{4})(?!$)", "$1 ");
    }

    static int mod97(String value) {
        int remainder = 0;
        for (char c : value.toCharArray()) {
            int digit = Character.isDigit(c) ? c - '0' : c - 'A' + 10;
            remainder = digit < 10 ? (remainder * 10 + digit) % 97 : (remainder * 100 + digit) % 97;
        }
        return remainder;
    }
}
