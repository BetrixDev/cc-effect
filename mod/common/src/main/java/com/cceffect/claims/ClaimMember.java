package com.cceffect.claims;

import java.util.UUID;

/** A player with a standing in a claim's team: {@code owner}, {@code officer}, {@code member} or {@code ally}. */
public record ClaimMember(UUID uuid, String rank) {
}
