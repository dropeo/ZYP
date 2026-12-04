package pt.atlas.core.transfer;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public record Transfer(
        UUID id,
        UUID customerId,
        UUID sourceAccountId,
        String destinationIban,
        UUID destinationAccountId,
        String beneficiaryName,
        BigDecimal amount,
        String description,
        String status,
        List<String> riskReasons,
        UUID entryId,
        OffsetDateTime createdAt,
        OffsetDateTime decidedAt,
        String decidedBy,
        String decisionNote) {

    public static final String COMPLETED = "COMPLETED";
    public static final String PENDING_REVIEW = "PENDING_REVIEW";
    public static final String REJECTED = "REJECTED";
}
