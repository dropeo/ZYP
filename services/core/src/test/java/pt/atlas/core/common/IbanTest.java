package pt.atlas.core.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class IbanTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "PT50 0002 0123 1234 5678 9015 4",
            "pt50000201231234567890154",
            "DE89 3704 0044 0532 0130 00",
            "ES91 2100 0418 4502 0005 1332",
            "FR14 2004 1010 0505 0001 3M02 606",
            "GB29 NWBK 6016 1331 9268 19"})
    void acceptsValidIbans(String iban) {
        assertThat(Iban.isValid(iban)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "PT50 0002 0123 1234 5678 9015 5",  // dígito de controlo errado
            "PT50 0002 0123 1234 5678 9015",    // comprimento errado
            "PT50 0002 0123 1234 5678 901A 4",  // letras num IBAN português
            "XX89 3704 0044 0532 0130 00",      // país desconhecido
            "",
            "   "})
    void rejectsInvalidIbans(String iban) {
        assertThat(Iban.isValid(iban)).isFalse();
    }

    @Test
    void rejectsNull() {
        assertThat(Iban.isValid(null)).isFalse();
    }

    @Test
    void generatesValidPortugueseIbansWithCheckDigits50() {
        for (long n = 1; n < 2_000; n += 7) {
            String iban = Iban.portuguese("0099", "0001", "%011d".formatted(n * 7_919));
            assertThat(iban).startsWith("PT50").hasSize(25);
            assertThat(Iban.isValid(iban)).as(iban).isTrue();
        }
    }

    @Test
    void generationRejectsMalformedParts() {
        assertThatThrownBy(() -> Iban.portuguese("99", "0001", "123")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void formatsInGroupsOfFour() {
        assertThat(Iban.format("PT50000201231234567890154")).isEqualTo("PT50 0002 0123 1234 5678 9015 4");
    }
}
