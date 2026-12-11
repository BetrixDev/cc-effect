package com.cceffect.claims;

import java.util.UUID;

/** The claim a position is in: the owning team, its colour as 0xRRGGBB, and whether it is force-loaded. */
public record ClaimInfo(UUID teamId, String teamName, int color, boolean party, boolean forceLoaded) {
}
