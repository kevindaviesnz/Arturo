/**
 * Guided, hidden-password terminal flow for `/my-key` so signed-in people can
 * inspect, enrol, unlock, lock, rotate, or revoke their personal Ed25519
 * signing key in plain English (~12-year-old reading level) with zero
 * cryptographic jargon or PEM dumps on screen.
 */

import { isInteractiveSession } from "../core/interactivity";
import { listEnterprises } from "../enterprise/enterpriseStore";
import { isOwner, signInOn, type Account } from "../identity/companySignIn";
import {
  enrollPersonSigningKey,
  formatPersonalKeySummaryForAccount,
  getUnlockedPersonalKeyId,
  listPersonSigningKeys,
  lockPersonSigningKey,
  revokePersonSigningKey,
  rotatePersonSigningKey,
  unlockPersonSigningKey,
  type PersonSigningKeyRecord,
} from "../identity/personSigningKeys";
import { RESET_CONFIRMATION_MINUTES } from "../runtime/chainLimits";
import type { WorkStreamEntry } from "./uiState";
import { getActiveTerminalAccount } from "./uiUserSession";

type PersonalKeyPending =
  | {
      readonly stage: "menu";
      readonly enterpriseId: string;
      readonly personName: string;
      readonly activeKeyId?: string;
      readonly isUnlocked: boolean;
      readonly askedAt: number;
    }
  | {
      readonly stage: "unlock-password";
      readonly enterpriseId: string;
      readonly personName: string;
      readonly askedAt: number;
    }
  | {
      readonly stage: "enroll-password" | "enroll-confirm";
      readonly mode: "enroll" | "rotate";
      readonly enterpriseId: string;
      readonly personName: string;
      readonly firstPassword?: string;
      readonly askedAt: number;
    }
  | {
      readonly stage: "revoke-reason" | "revoke-confirm";
      readonly enterpriseId: string;
      readonly personName: string;
      readonly keyId: string;
      readonly reason?: string;
      readonly askedAt: number;
    };

const QUIT_WORDS = ["q", "quit", "cancel"];

let personalKeyPending: PersonalKeyPending | undefined;

const entry = (label: string, body: string): WorkStreamEntry => ({
  actor: "Arturo",
  label,
  body,
});

function primaryEnterpriseForAccount(account: Account): string {
  const first = account.roles.keys().next().value;
  return first ?? listEnterprises()[0]?.id ?? "";
}

function findActiveKey(
  enterpriseId: string,
  personName: string
): PersonSigningKeyRecord | undefined {
  const target = personName.trim().toLowerCase();
  const match = listPersonSigningKeys(enterpriseId).find(
    (item) =>
      item.verified &&
      item.record.personName.trim().toLowerCase() === target &&
      item.record.status === "active"
  );
  return match && match.verified ? match.record : undefined;
}

/** Clears any open `/my-key` interactive prompt. SIDE EFFECT: Resets flow state. */
export function clearPersonalKeyPrompt(): void {
  personalKeyPending = undefined;
}

/** True while `/my-key` is waiting for a menu choice or hidden password. */
export function isPersonalKeyFlowOpen(now = Date.now()): boolean {
  if (!personalKeyPending) return false;
  return now - personalKeyPending.askedAt < RESET_CONFIRMATION_MINUTES * 60_000;
}

/**
 * True when the next line typed for `/my-key` is a password that the terminal
 * must mask and omit from command history.
 */
export function isPersonalKeySecret(now = Date.now()): boolean {
  if (!isPersonalKeyFlowOpen(now) || !personalKeyPending) return false;
  return (
    personalKeyPending.stage === "unlock-password" ||
    personalKeyPending.stage === "enroll-password" ||
    personalKeyPending.stage === "enroll-confirm"
  );
}

/**
 * Starts `/my-key` (or shows read-only status when non-interactive or when
 * `/my-key status` is passed).
 *
 * SIDE EFFECT: Reads active session & key registry; opens interactive flow when TTY.
 */
export function handleMyKeyCommand(
  args: readonly string[] = [],
  now = Date.now()
): readonly WorkStreamEntry[] {
  const account = getActiveTerminalAccount();
  if (!account) {
    return [
      entry(
        "Sign in first",
        "You need to be signed in to view or manage your personal signing key.\nRun /sign-in first, then run /my-key."
      ),
    ];
  }

  const enterpriseId = primaryEnterpriseForAccount(account);
  if (!enterpriseId) {
    return [
      entry(
        "Business needed",
        "Set up a business first with /setup before creating a personal signing key."
      ),
    ];
  }

  const personName = account.workerName;
  const activeKey = findActiveKey(enterpriseId, personName);
  const unlockedId = getUnlockedPersonalKeyId(enterpriseId, personName);
  const isUnlocked = Boolean(activeKey && unlockedId === activeKey.keyId);
  const summary = formatPersonalKeySummaryForAccount(enterpriseId, personName);
  const sub = (args[0] ?? "").trim().toLowerCase();

  const statusLines = [
    `Person        ${account.displayName || personName}`,
    `Status        ${summary}`,
    ...(activeKey
      ? [`Session       ${isUnlocked ? "Unlocked for this session" : "Locked (unlock before approving tasks)"}`]
      : []),
  ];

  if (sub === "status" || !isInteractiveSession()) {
    return [
      entry(
        "Your personal signing key",
        [
          ...statusLines,
          ...(!isInteractiveSession()
            ? ["", "Open an interactive terminal to set up, unlock, replace, or cancel your personal key."]
            : []),
        ].join("\n")
      ),
    ];
  }

  const canManageKeys = !signInOn(enterpriseId) || isOwner(enterpriseId, personName);
  const options: string[] = [];

  if (!activeKey) {
    if (canManageKeys) {
      options.push("1. Set up your personal signing key");
    } else {
      return [
        entry(
          "Your personal signing key",
          [
            ...statusLines,
            "",
            "Ask your business owner to confirm your personal signing key before you can set one up.",
          ].join("\n")
        ),
      ];
    }
  } else {
    options.push(
      isUnlocked
        ? "1. Lock your personal key now"
        : "1. Unlock your personal key for this session"
    );
    if (canManageKeys) {
      options.push("2. Replace (rotate) your personal key (keeps old approvals verified)");
      options.push("3. Cancel (revoke) this key if it was lost or stolen");
    }
  }

  personalKeyPending = {
    stage: "menu",
    enterpriseId,
    personName,
    activeKeyId: activeKey?.keyId,
    isUnlocked,
    askedAt: now,
  };

  return [
    entry(
      "Your personal signing key",
      [
        ...statusLines,
        "",
        ...options,
        "",
        "Reply with a number, or type q to cancel.",
      ].join("\n")
    ),
  ];
}

/**
 * Handles one reply to an open `/my-key` menu or hidden password prompt.
 *
 * SIDE EFFECT: Updates personal key flow state and may enrol, unlock, lock,
 * rotate, or revoke keys in SQLite / process memory.
 */
export function answerPersonalKeyPrompt(
  reply: string,
  now = Date.now()
): readonly WorkStreamEntry[] | undefined {
  if (!personalKeyPending) return undefined;
  const open = personalKeyPending;

  if (!isPersonalKeyFlowOpen(now)) {
    personalKeyPending = undefined;
    return [
      entry(
        "Timed out",
        `The /my-key step timed out after ${RESET_CONFIRMATION_MINUTES} minutes. Nothing was changed.`
      ),
    ];
  }

  const trimmed = reply.trim();
  if (QUIT_WORDS.includes(trimmed.toLowerCase())) {
    personalKeyPending = undefined;
    return [entry("Cancelled", "No problem — nothing was changed.")];
  }

  if (open.stage === "menu") {
    if (!open.activeKeyId) {
      if (trimmed !== "1") {
        return [entry("Your personal signing key", "Reply 1 to set up your personal signing key, or type q to cancel.")];
      }
      personalKeyPending = {
        stage: "enroll-password",
        mode: "enroll",
        enterpriseId: open.enterpriseId,
        personName: open.personName,
        askedAt: now,
      };
      return [
        entry(
          "Protect your personal key",
          "Choose a password to lock your personal key (at least 8 characters, hidden as you type).\nTip: using your Arturo sign-in password unlocks it automatically when you sign in.\n(q to cancel)"
        ),
      ];
    }

    if (trimmed === "1") {
      if (open.isUnlocked) {
        personalKeyPending = undefined;
        lockPersonSigningKey(open.enterpriseId, open.personName);
        return [
          entry(
            "Personal key locked",
            `Your personal key (${open.activeKeyId}) is now locked for this session. Run /my-key whenever you want to unlock it again.`
          ),
        ];
      }
      personalKeyPending = {
        stage: "unlock-password",
        enterpriseId: open.enterpriseId,
        personName: open.personName,
        askedAt: now,
      };
      return [
        entry(
          "Unlock your personal key",
          "Enter your personal signing key password (hidden as you type):\n(q to cancel)"
        ),
      ];
    }

    const canManageKeys = !signInOn(open.enterpriseId) || isOwner(open.enterpriseId, open.personName);
    if (trimmed === "2" && canManageKeys) {
      personalKeyPending = {
        stage: "enroll-password",
        mode: "rotate",
        enterpriseId: open.enterpriseId,
        personName: open.personName,
        askedAt: now,
      };
      return [
        entry(
          "Replace your personal key",
          "Choose a password for your new personal key (at least 8 characters, hidden as you type).\nYour older approvals stay verified against your retired key.\n(q to cancel)"
        ),
      ];
    }

    if (trimmed === "3" && canManageKeys) {
      personalKeyPending = {
        stage: "revoke-reason",
        enterpriseId: open.enterpriseId,
        personName: open.personName,
        keyId: open.activeKeyId,
        askedAt: now,
      };
      return [
        entry(
          "Cancel (revoke) personal key",
          `Why are you cancelling key ${open.activeKeyId}? (for example: "Laptop lost")\n(q to cancel)`
        ),
      ];
    }

    return [
      entry(
        "Your personal signing key",
        canManageKeys
          ? "Reply with 1, 2, or 3 — or type q to cancel."
          : "Reply with 1 — or type q to cancel."
      ),
    ];
  }

  if (open.stage === "unlock-password") {
    personalKeyPending = undefined;
    const outcome = unlockPersonSigningKey({
      enterpriseId: open.enterpriseId,
      personName: open.personName,
      password: reply,
    });
    if (!outcome.ok) {
      return [entry("[BLOCKED] Key not unlocked", `${outcome.reason}\nRun /my-key to try again.`)];
    }
    return [
      entry(
        "Personal key unlocked",
        `Verified — your personal key (${outcome.keyId}) is unlocked for this session. Your approvals will be signed with your own key.`
      ),
    ];
  }

  if (open.stage === "enroll-password") {
    if (reply.length < 8) {
      return [
        entry(
          "Password too short",
          "Password must be at least 8 characters to protect your personal signing key. Try again (hidden as you type), or type q to cancel."
        ),
      ];
    }
    personalKeyPending = {
      stage: "enroll-confirm",
      mode: open.mode,
      enterpriseId: open.enterpriseId,
      personName: open.personName,
      firstPassword: reply,
      askedAt: now,
    };
    return [
      entry(
        "Confirm password",
        "Enter the same password again to confirm (hidden as you type):\n(q to cancel)"
      ),
    ];
  }

  if (open.stage === "enroll-confirm") {
    if (reply !== open.firstPassword) {
      personalKeyPending = {
        stage: "enroll-password",
        mode: open.mode,
        enterpriseId: open.enterpriseId,
        personName: open.personName,
        askedAt: now,
      };
      return [
        entry(
          "Passwords did not match",
          "Those passwords did not match. Enter a password of at least 8 characters (hidden as you type), or type q to cancel."
        ),
      ];
    }
    personalKeyPending = undefined;
    const result =
      open.mode === "rotate"
        ? rotatePersonSigningKey({
            enterpriseId: open.enterpriseId,
            personName: open.personName,
            newPassword: reply,
            confirmedBy: open.personName,
            now,
          })
        : enrollPersonSigningKey({
            enterpriseId: open.enterpriseId,
            personName: open.personName,
            password: reply,
            confirmedBy: open.personName,
            now,
          });

    if (!result.ok) {
      return [entry("[BLOCKED] Personal key not created", result.reason)];
    }

    return [
      entry(
        open.mode === "rotate" ? "Personal key replaced" : "Personal key ready",
        [
          `Verified — your personal key (${result.record.keyId}) is active and unlocked for this session.`,
          "Your approvals will now be signed with your own key.",
          ...(open.mode === "rotate"
            ? ["Earlier approvals signed with your previous key remain verified."]
            : []),
        ].join("\n")
      ),
    ];
  }

  if (open.stage === "revoke-reason") {
    if (!trimmed) {
      return [entry("Cancel (revoke) personal key", "Please enter a short reason, or type q to cancel.")];
    }
    personalKeyPending = {
      stage: "revoke-confirm",
      enterpriseId: open.enterpriseId,
      personName: open.personName,
      keyId: open.keyId,
      reason: trimmed,
      askedAt: now,
    };
    return [
      entry(
        "Confirm key cancellation",
        [
          `Key to cancel  ${open.keyId}`,
          `Reason         ${trimmed}`,
          "",
          "Once cancelled, this key cannot sign new approvals and will show [ALERT] on review.",
          "Type yes to cancel this key, or q to keep it.",
        ].join("\n")
      ),
    ];
  }

  if (open.stage !== "revoke-confirm") {
    return undefined;
  }
  personalKeyPending = undefined;
  if (trimmed.toLowerCase() !== "yes") {
    return [entry("Cancelled", "No problem — your personal key was kept.")];
  }
  const revoked = revokePersonSigningKey({
    enterpriseId: open.enterpriseId,
    keyId: open.keyId,
    revokedBy: open.personName,
    reason: open.reason ?? "Cancelled by owner",
    now,
  });
  if (!revoked.ok) {
    return [entry("[BLOCKED] Key not cancelled", revoked.reason)];
  }
  return [
    entry(
      "Personal key cancelled",
      `[ALERT] Personal key ${revoked.record.keyId} has been cancelled (revoked). Run /my-key to set up a fresh key.`
    ),
  ];
}
