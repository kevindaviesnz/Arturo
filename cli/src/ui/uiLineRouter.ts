import { answerDecisionOrHandoverPassword, isOwnerSignInSecret } from "./uiOwnerSignIn";
import {
  handleUiCommand,
  handleUiNextConfirmation,
  handleUiResetConfirmation,
  clearPendingResetConfirmation,
  isResetConfirmationPending,
  abandonCommandMenu,
  activeCommandMenuModule,
  activeCommandMenuProgress,
  isCommandMenuActive,
  handleCommandMenuReply,
  isNextReviewActive,
  handleNextReviewReply,
  clearNextReview,
} from "./uiCommandHandlers";
import { commandContinuesSetup, isSetupFlowActive, isSetupOwnerPasswordSecret, replyToSetup } from "../setup/setupFlow";
import { clearStaffReview, handleUiStaffConfirmation, isStaffReviewActive, handleStaffReviewReply } from "./uiStaffingEntries";
import {
  clearPendingTaskSuggestions,
  handleUiSuggestConfirmation,
  readPendingTaskSuggestions,
} from "./uiSuggestEntries";
import { clearPendingModelState, handleUiModelReply, isModelMenuActive } from "./uiModelEntries";
import { abandonAddHumanWorkerFlow, handleAddHumanWorkerReply, isAddHumanWorkerFlowActive } from "./uiAddHumanWorkerFlow";
import { captureUiCommandOutput } from "./uiConsoleCapture";
import { handleTaskCreateCommand } from "../repl/taskRoutingCommands";
import { parseUiInput, type ParsedUiInput, type WorkStreamEntry } from "./uiState";
import { createUnhandledInputEntry } from "./uiUnhandledInput";
import { routePlainEnglishRequest } from "./uiPlainRequestRouting";
import {
  answerUserSignIn,
  clearUserSignInPrompt,
  formatLimitedWorkerUnhandledEntry,
  isLimitedWorkerSession,
  isUserSignInOpen,
} from "./uiUserSession";
import {
  answerPersonalKeyPrompt,
  clearPersonalKeyPrompt,
  isPersonalKeyFlowOpen,
  isPersonalKeySecret,
} from "./uiPersonalKeyFlow";
import {
  answerBudgetMenu,
  clearBudgetMenu,
  isBudgetMenuOpen,
} from "./uiBudgetCommand";
import {
  answerMcpMenu,
  clearMcpMenu,
  isMcpMenuOpen,
} from "./uiMcpCommand";
import { handleUiWorkerChatContinuation } from "./uiWorkerChatEntries";
import { handleUiAdviseContinuation } from "./uiAdviseEntries";

/**
 * How a submitted line was consumed.
 *
 * The terminal does not need this — it prints the entries either way. A driver
 * does: a scripted reply that lands on "unhandled" means the script and the
 * product have drifted apart, and that is worth saying out loud rather than
 * leaving as a "Not a command" entry scrolling past.
 */
export type UiLineRoute =
  | "guided-flow"
  | "confirmation"
  | "model-continuation"
  | "advise-continuation"
  | "worker-chat"
  | "command"
  | "plain-request"
  | "unhandled";

export type UiLineRouteResult = {
  readonly entries: readonly WorkStreamEntry[];
  readonly route: UiLineRoute;
};

/** The lines the interface handles itself, before any routing. PURE. */
export type UiLineControl = "empty" | "exit" | "clear" | "route";

/**
 * Classifies a submitted line.
 *
 * PURE: No side effects.
 */
export function classifyUiLine(
  submitted: string
): UiLineControl {
  const trimmed = submitted.trim();
  if (!trimmed) return "empty";
  if (trimmed === "/exit" || trimmed === "/quit") return "exit";
  if (trimmed === "/clear") return "clear";
  return "route";
}

/**
 * Ends every half-answered question, because a command answered none of them.
 *
 * Each flow in the precedence chain above can be left open by a command and
 * then claim the *next* plain line, which belongs to something else entirely.
 * That is not hypothetical: a half-added person outlived `/staff` and answered
 * the "yes" confirming the staffing plan, so the Workers were never applied and
 * a Task failed several steps later for having nobody to do it.
 *
 * Chat and advise are deliberately absent. They are conversations rather than
 * half-finished forms — plain text is their content, and they have their own
 * way out (`/chat end`), so a command typed during one is not an abandonment.
 *
 * Returns what was open, or undefined so the caller adds no noise.
 *
 * SIDE EFFECT: Clears whichever flow state was set.
 */
function namedAbandon(subject: string | undefined): { subject: string; unsaved: boolean } | undefined {
  return subject ? { subject, unsaved: true } : undefined;
}

function endOpenQuestion(): { subject: string; unsaved: boolean } | undefined {
  const open =
    abandonCommandMenu() ??
    namedAbandon(abandonAddHumanWorkerFlow()) ??
    namedAbandon(isStaffReviewActive() ? "reviewing the suggested team" : undefined) ??
    namedAbandon(isNextReviewActive() ? "reviewing the suggested Functions" : undefined) ??
    namedAbandon(isModelMenuActive() ? "choosing a model" : undefined) ??
    namedAbandon(isBudgetMenuOpen() ? "updating cloud AI budget" : undefined) ??
    namedAbandon(isMcpMenuOpen() ? "managing external tool servers" : undefined) ??
    namedAbandon(readPendingTaskSuggestions()?.selectedIndexes ? "picking a work type for suggested Tasks" : undefined);
  // Cleared unconditionally: naming the first one open is for the operator,
  // but leaving a second one set would reintroduce the same bug behind it.
  clearStaffReview();
  clearNextReview();
  clearPendingModelState();
  clearPendingTaskSuggestions();
  clearUserSignInPrompt();
  clearPersonalKeyPrompt();
  clearBudgetMenu();
  clearMcpMenu();
  // A pending /reset is single-use too: once the person has moved on, a later
  // "yes" must never be read as the go-ahead to wipe (reset brief final, story 1).
  clearPendingResetConfirmation();
  return open;
}

/**
 * The words that answer an open question rather than starting something: the
 * menu's own exits, the yes/no confirmations, and a numbered pick.
 *
 * None of them is a command. Typing one with a leading slash is a slip an
 * operator makes constantly, because every other line they type has one.
 */
const SLASH_PREFIXED_REPLY =
  /^\/(?:skip|cancel|yes|no|y|n|\d+)$/i;

/** Whether some flow is waiting on the operator's next plain reply. */
export function isGuidedFlowOpen(): boolean {
  return (
    isPersonalKeyFlowOpen() ||
    isBudgetMenuOpen() ||
    isMcpMenuOpen() ||
    isUserSignInOpen() ||
    isAddHumanWorkerFlowActive() ||
    isCommandMenuActive() ||
    isModelMenuActive() ||
    isStaffReviewActive() ||
    isNextReviewActive() ||
    isResetConfirmationPending() ||
    Boolean(readPendingTaskSuggestions()?.selectedIndexes)
  );
}

/**
 * Returns the short human-readable module name for whichever guided flow is
 * currently open (e.g. "task", "task signoff", "watch", "staff", "model"),
 * matching the exact precedence chain used by `routeUiLine`.
 */
export function activeGuidedModuleName(): string | undefined {
  if (isPersonalKeyFlowOpen()) return "my-key";
  if (isBudgetMenuOpen()) return "budget";
  if (isMcpMenuOpen()) return "mcp";
  if (isUserSignInOpen()) return "sign-in";
  if (isAddHumanWorkerFlowActive()) return "add person";
  const menuModule = activeCommandMenuModule();
  if (menuModule) return menuModule;
  if (isModelMenuActive()) return "model";
  if (isStaffReviewActive()) return "staff";
  if (isNextReviewActive()) return "next";
  if (isResetConfirmationPending()) return "reset";
  if (readPendingTaskSuggestions()?.selectedIndexes) return "suggest";
  return undefined;
}

/** Returns deterministic step progress (`{ current, total }`) for the open guided flow, if known. */
export function activeGuidedModuleProgress(): { readonly current: number; readonly total: number } | undefined {
  if (isUserSignInOpen() || isAddHumanWorkerFlowActive()) return undefined;
  return activeCommandMenuProgress();
}

/** Whether a destructive /reset confirmation is waiting on the operator. */
export function isResetModulePending(): boolean {
  return isResetConfirmationPending();
}

/**
 * Classifies a submitted line, forgiving a slash typed in front of an answer.
 *
 * `parseUiInput` treats a leading slash as a command unconditionally, so during
 * an open menu `/skip` was routed to the command branch: the flow was abandoned,
 * every answer already collected was discarded along with staff review, next
 * review and pending model state, and the operator was told "The terminal UI
 * does not handle /skip yet." The whole slash namespace behaved that way —
 * `/cancel`, `/yes`, `/1` all destroyed work in progress.
 *
 * Only the fixed reply words above are forgiven, and only while something is
 * actually waiting for an answer. A real command still ends the flow as before,
 * which is the behaviour the operator means when they type one.
 *
 * PURE: Reads flow state; does not mutate it.
 */
function readSubmittedLine(
  submitted: string
): ParsedUiInput {
  const parsed =
    parseUiInput(submitted);

  // Enter on its own, with a question open, is an empty answer rather than
  // nothing at all. parseUiInput calls it "empty", which the precedence chain
  // below skips because it only routes an "ask" — so the prompts that stopped
  // advertising "or type skip" had no way past them at all.
  if (
    parsed.kind === "empty" &&
    isGuidedFlowOpen()
  ) {
    return {
      kind: "ask",
      request: "",
    };
  }

  if (
    parsed.kind === "command" &&
    parsed.args.length === 0 &&
    SLASH_PREFIXED_REPLY.test(parsed.command) &&
    isGuidedFlowOpen()
  ) {
    return {
      kind: "ask",
      request: parsed.command.slice(1),
    };
  }

  return parsed;
}

/**
 * Routes one submitted line through the precedence chain the terminal uses.
 *
 * This lived inside the readline callback and was reachable nowhere else, which
 * meant anything driving Arturo programmatically could only call
 * `handleUiCommand` — enough to type a command, but not enough to answer a
 * single guided-menu question. Sharing one chain is what keeps a bot-driven
 * session and a person's session identical.
 *
 * The order is load-bearing and is preserved exactly: an open guided flow owns
 * the next plain-text reply ahead of any stale yes/no confirmation, because it
 * is the most specific thing the operator is answering.
 *
 * SIDE EFFECT: Runs the command and mutates whichever flow state claims it.
 */
export async function routeUiLine(
  submitted: string
): Promise<UiLineRouteResult> {
  // A password asked for by the owner sign-in or /sign-in is always the answer,
  // even if it starts with "/": it is never run as a command or shown back.
  if (isOwnerSignInSecret()) {
    if (isPersonalKeySecret()) {
      const answeredKey = answerPersonalKeyPrompt(submitted);
      if (answeredKey) return { entries: answeredKey, route: "confirmation" };
    }
    if (isUserSignInOpen()) {
      const answeredUser = answerUserSignIn(submitted);
      if (answeredUser) return { entries: answeredUser, route: "confirmation" };
    }
    if (isSetupOwnerPasswordSecret()) {
      return { entries: await replyToSetup(submitted), route: "guided-flow" };
    }
    const decision = await answerDecisionOrHandoverPassword(submitted);
    if (decision) return { entries: decision, route: "confirmation" };
    const answered = await handleUiResetConfirmation(submitted);
    return {
      entries: answered ?? [{ actor: "Arturo", label: "Nothing deleted", body: "The sign-in has ended. Nothing was deleted or changed." }],
      route: "confirmation",
    };
  }
  const parsed = readSubmittedLine(submitted);

  const guidedFlow = parsed.kind === "ask" && isPersonalKeyFlowOpen()
    ? answerPersonalKeyPrompt(parsed.request)
    : (parsed.kind === "ask" || parsed.kind === "empty") && isBudgetMenuOpen()
    ? answerBudgetMenu(parsed.kind === "ask" ? parsed.request : "")
    : (parsed.kind === "ask" || parsed.kind === "empty") && isMcpMenuOpen()
    ? await answerMcpMenu(parsed.kind === "ask" ? parsed.request : "")
    : parsed.kind === "ask" && isUserSignInOpen()
    ? answerUserSignIn(parsed.request)
    : parsed.kind === "ask" && isAddHumanWorkerFlowActive()
    ? handleAddHumanWorkerReply(parsed.request)
    : parsed.kind === "ask" && isCommandMenuActive()
      ? await handleCommandMenuReply(parsed.request)
      : parsed.kind === "ask" && isModelMenuActive()
        ? await handleUiModelReply(parsed.request)
        : parsed.kind === "ask" && isStaffReviewActive()
          ? await handleStaffReviewReply(parsed.request)
          : parsed.kind === "ask" && isNextReviewActive()
            ? handleNextReviewReply(parsed.request)
            : undefined;
  const confirmation = parsed.kind === "ask" && !guidedFlow
    ? (await handleUiResetConfirmation(parsed.request))
      ?? handleUiNextConfirmation(parsed.request)
      ?? handleUiStaffConfirmation(parsed.request)
      ?? handleUiSuggestConfirmation(
        parsed.request,
        (taskArgs) => captureUiCommandOutput(
          "Task created",
          () => handleTaskCreateCommand(taskArgs)
        )
      )
    : undefined;
  const modelContinuation = parsed.kind === "ask" && !guidedFlow && !confirmation
    ? await handleUiModelReply(parsed.request)
    : undefined;
  const adviseContinuation = parsed.kind === "ask" && !guidedFlow && !confirmation && !modelContinuation
    ? await handleUiAdviseContinuation(parsed.request)
    : undefined;
  const chatContinuation = parsed.kind === "ask" && !guidedFlow && !confirmation && !modelContinuation && !adviseContinuation
    ? await handleUiWorkerChatContinuation(parsed.request)
    : undefined;

  if (parsed.kind === "command") {
    // A command answers nothing that was asked, so the open flow ends here.
    // It always did; it just used to end in silence.
    //
    // Both flows, not just the menu. The add-human-worker flow sits first in
    // the precedence chain above, so one left open outlives the command and
    // then captures the next plain reply meant for something else: a half-added
    // person swallowed the "yes" confirming a staffing plan, the staffing was
    // never applied, and the Task that needed those Workers failed several
    // steps later with "no Worker assigned to it".
    //
    // /setup and bare /enterprise are the same route, so they resume rather
    // than abandon an open setup conversation.
    // A /reset question (or an owner sign-in) the person walks away from ends
    // here, and they are told nothing was deleted (reset brief final, story 6).
    const resetWasOpen = isResetConfirmationPending();
    const abandoned = commandContinuesSetup(parsed.command, parsed.args) && isSetupFlowActive()
      ? undefined
      : endOpenQuestion();
    // Also when /setup resumes rather than abandons: no command leaves a
    // /reset question armed behind it.
    clearPendingResetConfirmation();
    const commandEntries = await handleUiCommand(parsed.command, parsed.args);
    const entries = resetWasOpen
      ? [{ actor: "Arturo", label: "Question ended", body: "The question you were answering has ended. Nothing was deleted or changed." }, ...commandEntries]
      : commandEntries;
    const stopped = abandoned
      ? abandoned.unsaved
        ? `You were ${abandoned.subject}. That is not saved — nothing was created.`
        : `You were ${abandoned.subject}. What was already saved is still there. Type ${abandoned.subject.includes("staff") ? "/staff" : "/setup"} to continue.`
      : undefined;
    return {
      entries: stopped
        ? [
            {
              actor: "Arturo",
              label: "Stopped part-way",
              body: stopped,
            },
            ...entries,
          ]
        : entries,
      route: "command",
    };
  }
  if (guidedFlow) return { entries: guidedFlow, route: "guided-flow" };
  if (confirmation) return { entries: confirmation, route: "confirmation" };
  if (modelContinuation) {
    return { entries: modelContinuation, route: "model-continuation" };
  }
  if (adviseContinuation) {
    return { entries: adviseContinuation, route: "advise-continuation" };
  }
  if (chatContinuation) {
    return { entries: [chatContinuation], route: "worker-chat" };
  }
  if (parsed.kind === "ask") {
    if (!isLimitedWorkerSession()) {
      const routed = await routePlainEnglishRequest(parsed.request);
      if (routed) {
        return { entries: routed, route: "plain-request" };
      }
    }
  }
  const workerFallback = formatLimitedWorkerUnhandledEntry();
  return {
    entries: [
      workerFallback ??
        createUnhandledInputEntry(
          parsed.kind === "ask" ? parsed.request : ""
        ),
    ],
    route: "unhandled",
  };
}
