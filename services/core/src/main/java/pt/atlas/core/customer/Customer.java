package pt.atlas.core.customer;

import java.util.UUID;

public record Customer(UUID id, String username, String fullName, String nif) {
}
