/**
 * Multi-user terminal sessions, one-time invite redemption, and role-scoped
 * access control for non-owner Human Workers.
 *
 * Builds directly on `identity/companySignIn.ts` (`issueInvite`,
 * `redeemInvite`, `signIn`, `signOut`, `accountFromSession`, `isOwner`,
 * `maySignOff`, `mayGiveGoAhead`). Every active session token is verified
 * live against `accountFromSession` on each command so disabling a user,
 * rotating their password, or revoking sessions takes effect immediately.
 *
 * Security boundary note: In a local single-machine CLI, this enforces
 * application-level role boundaries for shared-terminal workflows and demos;
 * OS-level isolation against direct filesystem reads of SQLite requires
 * running Arturo behind a remote server/host.
 */

import { isInteractiveSession } from "../core/interactivity";
import { getEnterprise, getEnterpriseByIdOrName, listEnterprises } from "../enterprise/enterpriseStore";
import {
  accountFromSession,
  isOwner,
  issueInvite,
  mayGiveGoAhead,
  maySignOff,
  passwordProblem,
  redeemInvite,
  signIn,
  signOut,
  type Account,
} from "../identity/companySignIn";
import {
  formatPersonalKeySummaryForAccount,
  getActivePersonalKeyEnrolledAt,
  lockPersonSigningKey,
  unlockPersonSigningKey,
} from "../identity/personSigningKeys";
import { RESET_CONFIRMATION_MINUTES } from "../runtime/chainLimits";
import { getHumanTask, listHumanTasks, type HumanTask } from "../runtime/humanTaskStore";
import { formatNzTime } from "../core/nzTime";
import { startOwnerSignIn } from "./uiOwnerSignIn";
import type { OwnerPromptKind } from "./uiPromptState";
import type { WorkStreamEntry } from "./uiState";

type ActiveTerminalSession = {
  readonly token: string;
  readonly enterpriseId: string;
  readonly workerName: string;
};

type UserSignInPending =
  | { readonly mode: "password"; readonly stage: "name" | "password"; readonly name?: string; readonly askedAt: number }
  | { readonly mode: "invite"; readonly stage: "code" | "password" | "confirm"; readonly code?: string; readonly firstPassword?: string; readonly askedAt: number };

const QUIT_WORDS = ["q", "quit", "cancel"];

let activeSession: ActiveTerminalSession | undefined;
let userSignInPending: UserSignInPending | undefined;

const entry = (label: string, body: string): WorkStreamEntry => ({
  actor: "Arturo",
  label,
  body,
});

function samePerson(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function readFlag(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1]?.trim();
}

function firstPositional(args: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg.startsWith("--")) {
      if (arg === "--enterprise") i += 1;
      continue;
    }
    return arg.trim();
  }
  return undefined;
}

function primaryEnterpriseId(account: Account): string {
  const first = account.roles.keys().next().value;
  return first ?? listEnterprises()[0]?.id ?? "";
}

function isAccountOwnerFor(account: Account, enterpriseId: string): boolean {
  return account.roles.get(enterpriseId) === "owner" || isOwner(enterpriseId, account.workerName);
}

function isAccountOwner(account: Account): boolean {
  for (const [enterpriseId, role] of account.roles.entries()) {
    if (role === "owner" || isOwner(enterpriseId, account.workerName)) return true;
  }
  const primary = primaryEnterpriseId(account);
  return primary ? isOwner(primary, account.workerName) : false;
}

/**
 * Verifies the active terminal session live against `accountFromSession`.
 * Returns undefined (and drops stale state) when nobody is signed in or the
 * session has expired/been revoked/user disabled.
 *
 * SIDE EFFECT: Reads identity stores and may clear an expired session.
 */
export function getActiveTerminalAccount(): Account | undefined {
  if (!activeSession) return undefined;
  const verified = accountFromSession(activeSession.token);
  if (!verified) {
    activeSession = undefined;
    return undefined;
  }
  return verified;
}

/** Returns the verified signed-in user's name for the terminal prompt badge, or undefined. */
export function getActiveTerminalUserName(): string | undefined {
  return getActiveTerminalAccount()?.workerName;
}

/**
 * True when an authenticated non-owner Human Worker is signed in at the
 * terminal, activating strict fail-closed command & view scoping.
 *
 * SIDE EFFECT: Verifies the active session live.
 */
export function isLimitedWorkerSession(): boolean {
  const account = getActiveTerminalAccount();
  if (!account) return false;
  return !isAccountOwner(account);
}

/** Clears any open `/sign-in` prompt without ending an active session. */
export function clearUserSignInPrompt(): void {
  userSignInPending = undefined;
}

/** Ends the active terminal session (if any) and clears any open sign-in prompt. */
export function clearTerminalUserSession(): void {
  if (activeSession) {
    lockPersonSigningKey(activeSession.enterpriseId, activeSession.workerName);
    signOut(activeSession.token);
    activeSession = undefined;
  }
  userSignInPending = undefined;
}

/** Programmatically activates a verified session token (used by sign-in flows and tests). */
export function activateTerminalSessionToken(token: string): Account | undefined {
  const account = accountFromSession(token);
  if (!account) return undefined;
  if (activeSession && activeSession.token !== token) {
    signOut(activeSession.token);
  }
  activeSession = {
    token,
    enterpriseId: primaryEnterpriseId(account),
    workerName: account.workerName,
  };
  return account;
}

/** True when `/sign-in` is waiting for a name, invite code, or password. */
export function isUserSignInOpen(now = Date.now()): boolean {
  if (!userSignInPending) return false;
  return now - userSignInPending.askedAt < RESET_CONFIRMATION_MINUTES * 60_000;
}

/** True when the next line typed for `/sign-in` must be hidden from echo & history. */
export function isUserSignInSecret(now = Date.now()): boolean {
  if (!isUserSignInOpen(now) || !userSignInPending) return false;
  if (userSignInPending.mode === "invite") return true;
  return userSignInPending.stage === "password";
}

/** Returns the prompt badge kind when `/sign-in` is awaiting input. */
export function activeUserSignInPromptKind(now = Date.now()): OwnerPromptKind | undefined {
  if (!isUserSignInOpen(now) || !userSignInPending) return undefined;
  if (userSignInPending.mode === "invite" && userSignInPending.stage === "code") {
    return "invite-code";
  }
  if (isUserSignInSecret(now)) {
    return "password";
  }
  return "owner-name";
}

/** Whether a Human Task is assigned to the given person. PURE. */
export function isHumanTaskAssignedTo(task: HumanTask, workerName: string): boolean {
  return samePerson(task.owner, workerName) || samePerson(task.toWorker, workerName);
}

/**
 * Filters a Human Task list to only tasks assigned to the signed-in limited
 * worker; returns all tasks unchanged for owners or default terminal sessions.
 *
 * SIDE EFFECT: Verifies active session live.
 */
export function filterHumanTasksForActiveSession(
  tasks: readonly HumanTask[]
): readonly HumanTask[] {
  if (!isLimitedWorkerSession()) return tasks;
  const account = getActiveTerminalAccount();
  if (!account) return tasks;
  return tasks.filter((task) => isHumanTaskAssignedTo(task, account.workerName));
}

function formatWorkerPermissionsSummary(account: Account): string {
  const enterpriseId = primaryEnterpriseId(account);
  const isOwnerUser = isAccountOwner(account);
  const business = getEnterprise(enterpriseId)?.name ?? enterpriseId;
  const assignedOpen = listHumanTasks().filter(
    (task) => task.status === "open" && isHumanTaskAssignedTo(task, account.workerName)
  ).length;

  if (isOwnerUser) {
    return [
      `Signed in as: ${account.workerName} (owner of ${business})`,
      "Access: Full owner access.",
      ...(assignedOpen > 0 ? [`Open Human Tasks assigned to you: ${assignedOpen} (run /human-tasks)`] : []),
    ].join("\n");
  }

  const canSign = enterpriseId ? maySignOff(enterpriseId, account.workerName) : false;
  const canGoAhead = enterpriseId ? mayGiveGoAhead(enterpriseId, account.workerName) : false;
  const allowed: string[] = [
    "/human-tasks",
    "/human-task <id>",
    "/complete-human-task <id> \"<notes>\"",
    "/block-task <id> \"<reason>\"",
    "/artefact add ...",
  ];
  if (canGoAhead) allowed.push("/approvals", "/approve", "/reject");
  if (canSign) allowed.push("/signoff", "/resume", "/task inspect", "/task signoff", "/task setaside");
  allowed.push("/me", "/my-key", "/whoami", "/sign-out");

  return [
    `Signed in as: ${account.workerName} (worker at ${business})`,
    `Rights: Signs off: ${canSign ? "Yes" : "No"} · Gives go-aheads: ${canGoAhead ? "Yes" : "No"}`,
    `Open Human Tasks assigned to you: ${assignedOpen}${assignedOpen > 0 ? " (run /human-tasks)" : ""}`,
    `Available commands: ${allowed.join(", ")}`,
  ].join("\n");
}

function welcomeSignedInAccount(account: Account, headline: string): readonly WorkStreamEntry[] {
  return [entry(headline, formatWorkerPermissionsSummary(account))];
}

const INVITE_CODE_PATTERN = /^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/i;

/** Starts `/sign-in` (password login) or `/sign-in --code` (one-time invite redemption). */
export function handleSignInCommand(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  if (!isInteractiveSession()) {
    return [entry("Sign-in needs a terminal", "Signing in asks for a hidden password or invite code at an interactive terminal. Nothing was changed.")];
  }
  const useCode = args.includes("--code");
  const positional = firstPositional(args);
  const inlineCode =
    useCode && positional
      ? positional
      : positional && INVITE_CODE_PATTERN.test(positional)
        ? positional
        : undefined;

  if (inlineCode) {
    userSignInPending = { mode: "invite", stage: "password", code: inlineCode, askedAt: now };
    return [entry("Choose a password", "Invite code recognised. Choose a password (at least 8 characters, hidden as you type):\n(q to quit)")];
  }
  if (useCode) {
    userSignInPending = { mode: "invite", stage: "code", askedAt: now };
    return [entry("Sign in with invite code", "Enter your one-time invite code (hidden as you type):\n(q to quit)")];
  }
  if (positional) {
    userSignInPending = { mode: "password", stage: "password", name: positional, askedAt: now };
    return [entry("Sign in", `Enter ${positional}'s password (hidden as you type):\n(q to quit)`)];
  }
  userSignInPending = { mode: "password", stage: "name", askedAt: now };
  return [entry("Sign in", "Your name:\n(q to quit)")];
}

/** Handles one reply to an open `/sign-in` or `/sign-in --code` prompt. */
export function answerUserSignIn(reply: string, now = Date.now()): readonly WorkStreamEntry[] | undefined {
  if (!userSignInPending) return undefined;
  const open = userSignInPending;
  if (!isUserSignInOpen(now)) {
    userSignInPending = undefined;
    return [entry("Sign-in expired", `The sign-in timed out after ${RESET_CONFIRMATION_MINUTES} minutes. Run /sign-in to try again.`)];
  }

  const trimmed = reply.trim();
  if (QUIT_WORDS.includes(trimmed.toLowerCase())) {
    userSignInPending = undefined;
    return [entry("Sign-in cancelled", "Nothing was changed.")];
  }

  if (open.mode === "password") {
    if (open.stage === "name") {
      if (!trimmed) {
        return [entry("Sign in", "Enter your name, or type q to quit.")];
      }
      userSignInPending = { mode: "password", stage: "password", name: trimmed, askedAt: now };
      return [entry("Sign in", `Enter ${trimmed}'s password (hidden as you type):\n(q to quit)`)];
    }
    if (!trimmed) {
      return [entry("Sign in", `Enter ${open.name ?? "your"}'s password (hidden as you type), or type q to quit.`)];
    }
    userSignInPending = undefined;
    const outcome = signIn({ name: open.name ?? "", password: reply, from: "terminal", now });
    if ("refused" in outcome) {
      return [entry("Sign-in refused", outcome.refused)];
    }
    const account = activateTerminalSessionToken(outcome.token);
    if (!account) {
      signOut(outcome.token);
      return [entry("Sign-in refused", "Could not verify the new session. Nothing was changed.")];
    }
    const enterpriseId = primaryEnterpriseId(account);
    let keyNote: string | undefined;
    if (enterpriseId && getActivePersonalKeyEnrolledAt(enterpriseId, account.workerName) !== undefined) {
      const unlocked = unlockPersonSigningKey({
        enterpriseId,
        personName: account.workerName,
        password: reply,
      });
      keyNote = unlocked.ok
        ? `Personal key: Unlocked (${unlocked.keyId}) — your approvals will be signed with your own key.`
        : "Personal key: Locked — run /my-key to unlock before approving work.";
    }
    const baseWelcome = welcomeSignedInAccount(account, "Signed in");
    return keyNote
      ? [entry(baseWelcome[0]!.label, `${baseWelcome[0]!.body}\n${keyNote}`)]
      : baseWelcome;
  }

  // Invite-code redemption flow.
  if (open.stage === "code") {
    if (!trimmed) {
      return [entry("Sign in with invite code", "Enter your one-time invite code (hidden as you type), or type q to quit.")];
    }
    userSignInPending = { mode: "invite", stage: "password", code: trimmed, askedAt: now };
    return [entry("Choose a password", "Choose a password (at least 8 characters, hidden as you type):\n(q to quit)")];
  }
  if (open.stage === "password") {
    if (!trimmed) {
      return [entry("Choose a password", "Enter a password of at least 8 characters (hidden as you type), or type q to quit.")];
    }
    const problem = passwordProblem(reply);
    if (problem) {
      return [entry("Choose a password", `${problem} Try again (hidden as you type), or type q to quit.`)];
    }
    userSignInPending = { mode: "invite", stage: "confirm", code: open.code, firstPassword: reply, askedAt: now };
    return [entry("Confirm password", "Enter the same password again to confirm (hidden as you type):\n(q to quit)")];
  }
  if (reply !== open.firstPassword) {
    userSignInPending = { mode: "invite", stage: "password", code: open.code, askedAt: now };
    return [entry("Passwords did not match", "Those passwords did not match. Choose a password (at least 8 characters, hidden as you type):")];
  }
  userSignInPending = undefined;
  const redeemed = redeemInvite({ code: open.code ?? "", password: reply, now });
  if ("refused" in redeemed) {
    return [entry("Invite code refused", redeemed.refused)];
  }
  const account = activateTerminalSessionToken(redeemed.token);
  if (!account) {
    signOut(redeemed.token);
    return [entry("Invite code refused", "Could not verify the new session. Nothing was changed.")];
  }
  return welcomeSignedInAccount(account, "Password set and signed in");
}

/** Signs out the current terminal user session. */
export function handleSignOutCommand(): readonly WorkStreamEntry[] {
  const account = getActiveTerminalAccount();
  clearTerminalUserSession();
  if (!account) {
    return [entry("Not signed in", "No user session was active at this terminal.")];
  }
  return [entry("Signed out", `Signed out of ${account.workerName}. The terminal is back to default mode.`)];
}

/** Shows the currently signed-in user and their permissions. */
export function handleWhoAmICommand(): readonly WorkStreamEntry[] {
  const account = getActiveTerminalAccount();
  if (!account) {
    return [
      entry(
        "Not signed in",
        "No user session is active at this terminal.\nUse /sign-in (or /sign-in --code if you have an invite code)."
      ),
    ];
  }
  return [entry("Current user", formatWorkerPermissionsSummary(account))];
}

/**
 * Plain-English "Your account" view (`/me`): shows who you are signed in as,
 * your role, your permissions, and how to change your password or sign out.
 *
 * SIDE EFFECT: Verifies the active terminal session live.
 */
export function handleMeCommand(): readonly WorkStreamEntry[] {
  const account = getActiveTerminalAccount();
  if (!account) {
    return [
      entry(
        "Your account",
        [
          "Status        Not signed in",
          "",
          "Account actions",
          "  Sign in            /sign-in (or /sign-in --code with an invite code)",
          "  Turn on sign-in    /owner-password",
        ].join("\n")
      ),
    ];
  }

  const enterpriseId = primaryEnterpriseId(account);
  const business = getEnterprise(enterpriseId)?.name ?? enterpriseId;
  const owner = isAccountOwner(account);
  const canGoAhead = enterpriseId ? mayGiveGoAhead(enterpriseId, account.workerName) : false;
  const canSign = enterpriseId ? maySignOff(enterpriseId, account.workerName) : false;
  const displayName = account.displayName || account.workerName;

  const permissionsLine = owner
    ? "Full owner access (approve tasks to start, sign off finished work, manage people and safety rules)"
    : `Approve tasks to start: ${canGoAhead ? "Yes" : "No"} · Sign off finished work: ${canSign ? "Yes" : "No"}`;

  const actionLines = owner
    ? [
        "  Personal key       /my-key",
        "  Change password    /owner-password",
        '  Invite someone     /invite "<person>"',
        "  Recover password   /owner-change recover",
        "  Sign out           /sign-out",
      ]
    : [
        "  Personal key       /my-key",
        `  Reset password     Ask the business owner for /invite "${displayName}", then run /sign-in --code`,
        "  Sign out           /sign-out",
      ];

  const personalKeyLine = enterpriseId
    ? formatPersonalKeySummaryForAccount(enterpriseId, account.workerName)
    : "Not set up — approvals use the shared computer key (tamper-checked, not personal-key signed).";

  return [
    entry(
      "Your account",
      [
        `Name          ${displayName}`,
        `Role          ${owner ? "Owner" : "Team member"} at ${business}`,
        `Permissions   ${permissionsLine}`,
        `Personal key  ${personalKeyLine}`,
        "",
        "Account actions",
        ...actionLines,
      ].join("\n")
    ),
  ];
}

/**
 * Tailored fallback for unclaimed plain text while a limited Human Worker is
 * signed in, listing only commands they are authorised to run instead of
 * owner/admin commands like /overview or /tasks.
 */
export function formatLimitedWorkerUnhandledEntry(): WorkStreamEntry | undefined {
  if (!isLimitedWorkerSession()) return undefined;
  const account = getActiveTerminalAccount();
  if (!account) return undefined;
  return entry(
    "Not a command",
    [
      "Arturo didn't recognise that. Commands start with a slash (/).",
      "",
      formatWorkerPermissionsSummary(account),
    ].join("\n")
  );
}

function formatIssuedInvite(outcome: { readonly code: string; readonly person: string; readonly expiresAt: number }): readonly WorkStreamEntry[] {
  return [
    entry(
      "Invite code created",
      [
        `One-time invite code for ${outcome.person}:`,
        "",
        `  ${outcome.code}`,
        "",
        `Expires: ${formatNzTime(outcome.expiresAt)} (24 hours; single use).`,
        `Give this code to ${outcome.person}. They sign in and choose their password with:`,
        "  /sign-in --code",
      ].join("\n")
    ),
  ];
}

/**
 * `/invite "<person>" [--enterprise "<business>"]` — owner-only command that
 * issues a one-time invite code so a registered Human Worker can set a
 * password and sign in to a role-scoped session.
 */
export function handleInviteCommand(args: readonly string[], now = Date.now()): readonly WorkStreamEntry[] {
  const person = firstPositional(args);
  if (!person) {
    return [entry("Usage", 'Use /invite "<person>" [--enterprise "<business>"]\nAdd the person first with /staff (option 2: Add a person).')];
  }

  const enterpriseRef = readFlag(args, "--enterprise");
  const enterprises = listEnterprises();
  const enterprise = enterpriseRef
    ? getEnterpriseByIdOrName(enterpriseRef)
    : enterprises.length === 1
      ? enterprises[0]
      : undefined;

  if (!enterprise) {
    return [
      entry(
        "Business needed",
        enterprises.length === 0
          ? "Set up a business first with /setup."
          : 'More than one business exists. Name which one with --enterprise "<business>".'
      ),
    ];
  }

  const currentAccount = getActiveTerminalAccount();
  if (currentAccount && isAccountOwnerFor(currentAccount, enterprise.id)) {
    const issued = issueInvite({ enterpriseId: enterprise.id, person, actor: currentAccount, now });
    if ("refused" in issued) return [entry("Invite refused", issued.refused)];
    return formatIssuedInvite(issued);
  }

  if (!isInteractiveSession()) {
    const issued = issueInvite({ enterpriseId: enterprise.id, person, actor: currentAccount, now });
    if ("refused" in issued) return [entry("Invite refused", issued.refused)];
    return formatIssuedInvite(issued);
  }

  return startOwnerSignIn(
    `issue an invite code for ${person}`,
    (account) => {
      if (!account) {
        return [entry("Invite refused", "Owner sign-in failed. No invite code was created.")];
      }
      const issued = issueInvite({ enterpriseId: enterprise.id, person, actor: account, now });
      if ("refused" in issued) return [entry("Invite refused", issued.refused)];
      return formatIssuedInvite(issued);
    },
    now
  );
}

export type SessionAccessResult =
  | { readonly allowed: true; readonly args: readonly string[] }
  | { readonly allowed: false; readonly entries: readonly WorkStreamEntry[] };

const ALWAYS_ALLOWED_FOR_WORKER = new Set([
  "/me",
  "/my-key",
  "/budget",
  "/mcp",
  "/whoami",
  "/sign-out",
  "/sign-in",
  "/help",
  "/clear",
  "/exit",
  "/quit",
  "/human-tasks",
  "/files",
  "/artefacts",
]);

const WORKER_ALLOWED_ARTEFACT_SUBCOMMANDS = new Set([
  "add",
  "version",
  "inspect",
  "verify",
  "read",
  "open",
]);

const WORKER_ALLOWED_SIGN_OFF_TASK_SUBCOMMANDS = new Set([
  "inspect",
  "signoff",
  "setaside",
  "bundle",
]);

/**
 * Enforces fail-closed command and record scoping when a non-owner Human
 * Worker is signed in at the terminal. Returns `{ allowed: true, args }`
 * (possibly injecting `--as "<signed-in person>"` for their own Human Tasks)
 * or `{ allowed: false, entries }`.
 *
 * SIDE EFFECT: Verifies the active session and reads Human Task ownership.
 */
export function enforceTerminalSessionAccess(
  command: string,
  args: readonly string[]
): SessionAccessResult {
  if (!isLimitedWorkerSession()) {
    return { allowed: true, args };
  }
  const account = getActiveTerminalAccount();
  if (!account) {
    return { allowed: true, args };
  }
  const enterpriseId = primaryEnterpriseId(account);

  const normalized = command.trim().toLowerCase();
  const deny = (reason: string): SessionAccessResult => ({
    allowed: false,
    entries: [
      entry(
        "Access restricted",
        [
          reason,
          "",
          formatWorkerPermissionsSummary(account),
        ].join("\n")
      ),
    ],
  });

  if (ALWAYS_ALLOWED_FOR_WORKER.has(normalized)) {
    return { allowed: true, args };
  }

  if (normalized === "/human-task") {
    const id = args[0]?.trim();
    if (!id) return { allowed: true, args };
    const task = getHumanTask(id);
    if (!task || !isHumanTaskAssignedTo(task, account.workerName)) {
      return deny(`You can only inspect Human Tasks assigned to ${account.workerName}.`);
    }
    return { allowed: true, args };
  }

  if (normalized === "/complete-human-task" || normalized === "/block-task") {
    const id = args[0]?.trim();
    if (id && !id.startsWith("--")) {
      const task = getHumanTask(id);
      if (!task || !isHumanTaskAssignedTo(task, account.workerName)) {
        return deny(`You can only update Human Tasks assigned to ${account.workerName}.`);
      }
    }
    const suppliedAs = readFlag(args, "--as");
    if (suppliedAs && !samePerson(suppliedAs, account.workerName)) {
      return deny(`You are signed in as ${account.workerName} and cannot record work as ${suppliedAs}.`);
    }
    if (normalized === "/complete-human-task" && args.length >= 2 && !suppliedAs) {
      return { allowed: true, args: [...args, "--as", account.workerName] };
    }
    return { allowed: true, args };
  }

  if (normalized === "/file" || normalized === "/artefact") {
    const sub = (args[0] ?? "").trim().toLowerCase();
    if (!sub || WORKER_ALLOWED_ARTEFACT_SUBCOMMANDS.has(sub)) {
      const suppliedCreatedBy = readFlag(args, "--created-by");
      if (suppliedCreatedBy && !samePerson(suppliedCreatedBy, account.workerName)) {
        return deny(`You are signed in as ${account.workerName} and cannot record files as ${suppliedCreatedBy}.`);
      }
      return { allowed: true, args };
    }
    return deny(`As ${account.workerName}, you can add, version, inspect, or verify files, but cannot run ${normalized} ${sub}.`);
  }

  const canGoAhead = enterpriseId ? mayGiveGoAhead(enterpriseId, account.workerName) : false;
  if (
    canGoAhead &&
    (normalized === "/approvals" || normalized === "/approval-status" || normalized === "/approve" || normalized === "/reject")
  ) {
    const suppliedAs = readFlag(args, "--as");
    if (suppliedAs && !samePerson(suppliedAs, account.workerName)) {
      return deny(`You are signed in as ${account.workerName} and cannot decide as ${suppliedAs}.`);
    }
    return { allowed: true, args };
  }

  const canSign = enterpriseId ? maySignOff(enterpriseId, account.workerName) : false;
  if (canSign && (normalized === "/signoff" || normalized === "/resume")) {
    const suppliedAs = readFlag(args, "--as");
    if (suppliedAs && !samePerson(suppliedAs, account.workerName)) {
      return deny(`You are signed in as ${account.workerName} and cannot act as ${suppliedAs}.`);
    }
    return { allowed: true, args };
  }
  if (canSign && normalized === "/task") {
    const sub = (args[0] ?? "").trim().toLowerCase();
    if (WORKER_ALLOWED_SIGN_OFF_TASK_SUBCOMMANDS.has(sub)) {
      const suppliedAs = readFlag(args, "--as");
      if (suppliedAs && !samePerson(suppliedAs, account.workerName)) {
        return deny(`You are signed in as ${account.workerName} and cannot sign off as ${suppliedAs}.`);
      }
      return { allowed: true, args };
    }
  }

  return deny(`Signed in as ${account.workerName} (worker). ${command} is restricted to owners or authorised roles.`);
}
