package pt.atlas.core.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import pt.atlas.core.account.PayeeVerification.Match;

class PayeeVerificationTest {

    @ParameterizedTest
    @CsvSource({
            "Ana Sofia Ribeiro, Ana Sofia Ribeiro, MATCH",
            "Ana Sofia Ribeiro, ana sofia ribeiro, MATCH",
            "João da Silva,     Joao Silva,        MATCH",
            "Ana Sofia Ribeiro, Ana Ribeiro,       CLOSE_MATCH",
            "Ana Sofia Ribeiro, Ana Costa,         NO_MATCH",
            "Ana Sofia Ribeiro, Bruno Costa,       NO_MATCH"})
    void comparesNamesIgnoringCaseAccentsAndParticles(String holder, String given, Match expected) {
        assertThat(PayeeVerification.compare(holder, given).result()).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({"Ana Sofia Ribeiro, Ana Ribeiro"})
    void closeMatchSuggestsTheRegisteredName(String holder, String given) {
        assertThat(PayeeVerification.compare(holder, given).suggestedName()).isEqualTo(holder);
    }
}
