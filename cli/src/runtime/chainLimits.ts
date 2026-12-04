/**
 * Every fixed limit on how far Arturo carries work on by itself, in one place
 * (scenario additions final, S8 and "Limits"). No setting raises any of them.
 *
 * chainLimits.test.ts asserts their order: AI-in-a-row (1 <= 2 <= 4) <= plan
 * steps (4) <= chain depth (6). A fan-in takes its deepest input plus 1.
 *
 * PURE: No side effects.
 */

/**
 * Everything Arturo starts by itself, across every kind of record, counted
 * by one `chainDepth` that createTask stamps: a Task that follows another is
 * one deeper than it (S2). Replaces MAX_FOLLOW_UP_DEPTH (3), which is retired.
 */
export const MAX_CHAIN_DEPTH = 6;

/**
 * AI results in a row with no person's sign-off (owner decision 10). Not the
 * same as MAX_ROUTE_STEPS or PASS_ON_STEPS.
 */
export const AI_IN_A_ROW = {
  /** Business work. */
  business: 4,
  /** On a law matter. */
  matter: 2,
  /** When Arturo is choosing the next step on a matter. */
  chosenOnMatter: 1,
} as const;

/** Rows in a plan, person steps included (agreed multi-worker brief). */
export const MAX_PLAN_STEPS = 4;

/** Every loop round, original and extended (S2, L3). */
export const MAX_LOOP_ROUNDS = 5;

/** How many times one result is passed on before it comes to a person: a check is never checked again. */
export const PASS_ON_STEPS = 1;

/** The most steps a route has after the business function it starts from. */
export const MAX_ROUTE_STEPS = 2;

/** Starts of one recurring job in a day, NZ time (subtasks and recurring jobs brief). The cost limit is the main brake. */
export const MAX_DAILY_STARTS = 20;

/** Results of one recurring job waiting for sign-off at once (subtasks and recurring jobs brief). */
export const MAX_AWAITING_SIGNOFF = 3;

/** Hours between switching on from a phone and it taking effect (phone switch-on brief). */
export const SWITCH_ON_COOLING_OFF_HOURS = 12;

/** The reason given for turning web search on for a business (W1, BC2), and the optional note for turning it off (W4). */
export const WEB_SEARCH_REASON_MAX_CHARS = 500;

/** The search words of one web step: a person's own, never a model's (S4). */
export const WEB_SEARCH_QUERY_MAX_CHARS = 500;

/** Default life of an off-terminal sign-off or set-aside link, in milliseconds (off-terminal sign-off brief). An owner may only shorten this, not lengthen it. */
export const OFF_TERMINAL_LINK_LIFE_MS = 3 * 24 * 60 * 60 * 1000;

/** Life of an owner-started passkey enrolment link, in milliseconds (off-terminal sign-off brief). */
export const ENROLMENT_LINK_LIFE_MS = 30 * 60 * 1000;

/** Hours a newly enrolled passkey must wait before the owner can confirm it, and before it can sign anything off (off-terminal sign-off brief). Same length as the switch-on wait. */
export const ENROLMENT_CONFIRM_WAIT_HOURS = 12;

/**
 * An owner may only shorten the off-terminal sign-off link life, never lengthen it.
 * Missing, zero, or invalid requests use the default.
 */
export function resolveOffTerminalLinkLifeMs(requestedMs?: number): number {
  if (
    requestedMs === undefined ||
    !Number.isFinite(requestedMs) ||
    requestedMs <= 0
  ) {
    return OFF_TERMINAL_LINK_LIFE_MS;
  }
  return Math.min(Math.floor(requestedMs), OFF_TERMINAL_LINK_LIFE_MS);
}

/**
 * How long a pending /reset question stays open (reset brief final, story 1).
 * After this it is cleared, and the person types /reset again.
 */
export const RESET_CONFIRMATION_MINUTES = 5;

/** Wrong business names in a row before the /reset question ends (story 6). */
export const RESET_NAME_MISSES = 2;

/**
 * The wait before switching "keep signed records" off, or lifting a legal
 * hold, takes effect: the agreed loosening pattern (reset brief final, story 5).
 */
export const KEEP_SIGNED_RECORDS_LOOSENING_HOURS = 12;

/**
 * AI acts in a row an AI worker's acceptance may make: an AI-written result
 * and one AI acceptance. Only a person's verified sign-off resets the count
 * (worker sign-off final, point 6).
 */
export const AI_ACCEPTANCE_MAX_AI_ACTS = 2;

/**
 * The largest shared sign-off bundle given to an AI signer, in characters. A
 * bundle bigger than this is refused, never shortened (worker sign-off
 * final, point 18).
 */
export const SIGN_OFF_BUNDLE_MAX_CHARS = 60_000;

/**
 * The wait before a loosening of who may sign off takes effect: an AI grant,
 * or switching off "a person must sign off" (worker sign-off final, point 8).
 */
export const SIGN_OFF_LOOSENING_HOURS = 12;

/**
 * The wait before a change of owner can be completed (identity fence,
 * THREAT_MODEL item 4). A constant: no flag, setting or environment variable
 * shortens it.
 */
export const OWNER_CHANGE_LOOSENING_HOURS = 12;

/**
 * The wait before a hosted relay may be used for off-terminal sign-off
 * (THREAT_MODEL item 28, Grace's loosening for the phone route). A constant:
 * no flag, setting or environment variable shortens it. Defaults never loosen
 * (item 35).
 */
export const HOSTED_RELAY_LOOSENING_HOURS = 12;

/**
 * After this many wrong recovery codes, recovery is locked (THREAT_MODEL
 * item 36). A constant: no flag, setting or environment variable changes it.
 */
export const OWNER_RECOVERY_MAX_GUESSES = 5;

/**
 * How long recovery stays locked after too many wrong codes (THREAT_MODEL
 * item 36). A constant: no flag, setting or environment variable shortens it.
 */
export const OWNER_RECOVERY_LOCKOUT_HOURS = 24;
