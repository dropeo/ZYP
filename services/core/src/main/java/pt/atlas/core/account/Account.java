package pt.atlas.core.account;

import java.math.BigDecimal;
import java.util.UUID;

public record Account(
        UUID id,
        UUID customerId,
        String code,
        String iban,
        String name,
        String kind,
        String status,
        String currency,
        BigDecimal balance,
        boolean allowNegative) {

    public boolean active() {
        return "ACTIVE".equals(status);
    }

    public boolean isSystem() {
        return "SYSTEM".equals(kind);
    }

    public boolean canPay(BigDecimal amount) {
        return allowNegative || balance.compareTo(amount) >= 0;
    }
}
