/**
 * The one list of what /reset clears, and what it keeps (reset brief final,
 * "the wipe is complete"). The warning, the wipe and the coverage test all
 * read this list, so what Arturo says it deletes is what the code deletes.
 *
 * resetRegistry.test.ts fails when a table in storage/database.ts, or a
 * storage/*Repository.ts file, has no entry here: every new store needs a
 * clear-or-keep decision before it ships.
 *
 * Database entries run inside one runtime database transaction, so the
 * database is emptied all at once or not at all. File and in-memory entries
 * run after it. A marker file in the data directory says a wipe is under
 * way; if Arturo stops part-way, the next start finishes the wipe
 * (finishInterruptedReset), so a failure never leaves a silent half-state.
 *
 * SIDE EFFECT: The clear functions delete records.
 */

import fs from "node:fs";
import path from "node:path";

import { clearArtefacts } from "../artefacts/artefactStore";
import { clearBusinessFunctionDefinitions } from "../business/businessFunctionDefinitionStore";
import { clearBusinessFunctions } from "../business/businessFunctionRuntimeStore";
import { clearFunctionChecks } from "../business/functionChecks";
import { clearFunctionMarks } from "../business/functionMark";
import { clearTerminalOnlyMarks } from "../business/terminalOnlyMark";
import { clearFunctionOrigins } from "../business/functionOrigin";
import { clearSignOffRules } from "../business/signOffRules";
import { endWorkerChat } from "../chat/workerChat";
import { clearClients } from "../clients/clientStore";
import { clearEvents } from "../control/eventStore";
import { clearRuns } from "../control/runStore";
import { clearWorkers, initializeDefaultWorkers } from "../control/workers";
import { clearWorkflows } from "../control/workflows";
import { clearDelegationRequests } from "../delegation/delegationStore";
import { clearEnterprises } from "../enterprise/enterpriseStore";
import { clearJobCompletionEventRules } from "../events/jobCompletionEventRuleStore";
import { clearSignIn } from "../identity/companySignIn";
import { clearIdentityRecords } from "../identity/organisationIdentity";
import { clearPersonSigningKeys } from "../identity/personSigningKeys";
import { resetWebSearchSessionUsage } from "../integrations/webSearch";
import { clearWatchedFolders } from "../intake/watchedFolderRuntime";
import { getKernelSnapshotFile } from "../kernel/kernelPersistence";
import { resetModelRoutingUsage } from "../llm/modelRouting";
import { clearOperationalMemory } from "../memory/operationalMemoryStore";
import { clearOffTerminalLinks } from "../offterminal/offTerminalLinks";
import { clearOffTerminalPath } from "../offterminal/offTerminalPathState";
import { clearPasskeys } from "../offterminal/passkeys";
import { clearRealPersonTest } from "../offterminal/realPersonTest";
import { clearSignOffSessions } from "../offterminal/signOffPages";
import { clearTerminalUserSession } from "../ui/uiUserSession";
import { clearVerifiedEmails } from "../offterminal/verifiedEmail";
import { clearApprovalChains } from "../runtime/approvalChainStore";
import { clearHandOffs } from "../runtime/handOff";
import { clearHumanTasks } from "../runtime/humanTaskStore";
import { clearJobs } from "../runtime/jobQueue";
import { clearNextActions } from "../runtime/nextActions";
import { clearNotifications } from "../runtime/notificationStore";
import { clearPassOns } from "../runtime/passOnRules";
import { clearOversightGovernance } from "../runtime/oversightGovernance";
import { clearProcedures } from "../procedures/procedureStore";
import { clearProviderSends } from "../runtime/providerSendLog";
import { clearResultSetAsides } from "../runtime/resultSetAside";
import { clearResultSignOffs } from "../runtime/resultSignOff";
import { clearRuntimeEventStore } from "../runtime/runtimeEventStore";
import { clearScheduledJobs as clearScheduledJobQueue } from "../runtime/scheduledJobStore";
import { clearWebSearchSwitches } from "../runtime/webSearchSwitch";
import { clearWorkflowRuns } from "../runtime/workflowRunStore";
import { clearEventSchedules } from "../scheduling/eventScheduleStore";
import { clearDraftsFor } from "../staffing/draftsFor";
import { clearEmailAcceptances } from "../staffing/emailAcceptance";
import { clearHandBacks } from "../staffing/handBack";
import { clearStaffingAssignments } from "../staffing/staffingStore";
import { writePrivateFileAtomic } from "../storage/atomicFile";
import { clearCronJobs } from "../storage/cronJobRepository";
import { clearDeadLetterQueue } from "../storage/deadLetterQueueRepository";
import { clearPolicyAuditLog } from "../storage/policyAuditLogRepository";
import { clearPolicyRules } from "../storage/policyRepository";
import { clearRuntimeReplayAttestations } from "../storage/runtimeReplayAttestationRepository";
import { clearRuntimeReplayCheckpoint } from "../storage/runtimeReplayCheckpointRepository";
import { runtimeDb } from "../storage/runtimeDatabase";
import { resolveRuntimeDataDirectory } from "../storage/runtimeStoragePaths";
import { clearScheduledJobs as clearPersistedScheduledJobs } from "../storage/scheduledJobRepository";
import { clearAllRuntimeSettings } from "../storage/settingsRepository";
import { clearAllWorkerChatMessages } from "../storage/workerChatRepository";
import { clearTaskAuthors } from "../storage/taskAuthorRepository";
import { clearAiAcceptanceSeen } from "../storage/aiAcceptanceSeenRepository";
import { clearPracticeSettings } from "../work/practiceSetting";
import { clearWorkSends } from "../work/workSendLog";
import { clearWork } from "../work/workStore";
import { clearKeepSignedRecords } from "./keepSignedRecords";
import { clearOwnerChanges } from "../identity/ownerChange";
import { clearHostedRelayLoosening } from "../offterminal/hostedRelayLoosening";
import { clearOwnerRecovery } from "../identity/ownerRecoveryCode";
import { clearBusinessBudgets } from "../llm/budgetPolicy";
import { clearCostLedger } from "../llm/costLedger";
import { clearMcpServers } from "../mcp/mcpRegistry";
import { clearPersistedMcpWriteExecutions } from "../storage/mcpWriteExecutionRepository";

export type ResetEntry = {
  readonly id: string;
  /** Plain words for the warning's "everything else" list. */
  readonly words: string;
  /** Where the records live: in the runtime database, in files, or only in this process. */
  readonly store: "database" | "file" | "memory";
  /** Tables in storage/database.ts this entry empties. */
  readonly tables: readonly string[];
  /** storage/*Repository.ts files this entry covers. */
  readonly repositories: readonly string[];
} & (
  | { readonly decision: "clear"; readonly clear: () => void }
  | { readonly decision: "keep"; readonly why: string }
);

const db = (id: string, words: string, tables: readonly string[], repositories: readonly string[], clear: () => void): ResetEntry =>
  ({ id, words, store: "database", tables, repositories, decision: "clear", clear });
const file = (id: string, words: string, repositories: readonly string[], clear: () => void): ResetEntry =>
  ({ id, words, store: "file", tables: [], repositories, decision: "clear", clear });
const memory = (id: string, words: string, clear: () => void): ResetEntry =>
  ({ id, words, store: "memory", tables: [], repositories: [], decision: "clear", clear });

function deleteFileIfPresent(filePath: string): void {
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

export const RESET_REGISTRY: readonly ResetEntry[] = [
  // Signed records first: the loss that matters most.
  db("sign-offs", "sign-offs", ["result_sign_offs", "result_ai_acceptances"], ["resultSignOffRepository", "resultAiAcceptanceRepository"], clearResultSignOffs),
  db("sign-off-rules", "who may sign off each business function, and AI workers' grants", ["sign_off_rules", "ai_sign_off_grants"], ["signOffRuleRepository"], clearSignOffRules),
  db("go-aheads", "go-aheads", ["approval_chains"], ["approvalChainRepository"], clearApprovalChains),
  db("email-acceptances", "emailed-acceptance notes", ["email_acceptances"], ["emailAcceptanceRepository"], clearEmailAcceptances),
  db("set-asides", "set-aside results", ["result_set_asides"], ["resultSetAsideRepository"], clearResultSetAsides),
  db("sign-in", "sign-in, passwords, invites, sign-off and go-ahead rights and the record of who changed them", ["company_sign_in", "sign_in_passwords", "sign_in_invites", "sign_off_grants", "go_ahead_rights", "authority_changes"], ["signInRepository", "goAheadRightRepository"], clearSignIn),
  db("person-signing-keys", "personal Ed25519 signing keys", ["person_signing_keys"], ["personSigningKeyRepository"], clearPersonSigningKeys),
  db("identity", "accounts, sessions and the identity decision record", ["identity_users", "enterprise_user_memberships", "enterprise_worker_memberships", "identity_sessions", "identity_decision_audit"], [], clearIdentityRecords),
  db("keep-signed-records", "the keep-signed-records setting", ["keep_signed_records"], ["keepSignedRecordsRepository"], clearKeepSignedRecords),
  // The record of each change of owner outside the data folder stays (THREAT_MODEL item 4); only the working copy goes.
  db("owner-changes", "the working copy of any change of owner (its record outside the data folder stays)", ["owner_changes"], ["ownerChangeRepository"], clearOwnerChanges),
  db("hosted-relay-loosening", "the working copy of a hosted-relay loosening (its record outside the data folder stays)", ["hosted_relay_loosening"], ["hostedRelayLooseningRepository"], clearHostedRelayLoosening),
  db("owner-recovery", "the owner's recovery code, email on record, and any waiting recovery (its record outside the data folder stays; /reset revokes the live code)", ["owner_recovery_codes", "owner_recoveries", "owner_emails"], ["ownerRecoveryRepository"], clearOwnerRecovery),
  // Businesses, people, AI workers and work.
  db("enterprises", "businesses", ["enterprises"], ["enterpriseRepository"], clearEnterprises),
  db("workers", "people and AI workers", ["workers"], ["workerRepository"], clearWorkers),
  db("function-definitions", "Functions", ["business_function_definitions"], ["businessFunctionDefinitionRepository"], clearBusinessFunctionDefinitions),
  db("function-runtimes", "running Functions", ["business_function_runtimes"], ["businessFunctionRuntimeRepository"], clearBusinessFunctions),
  db("staffing", "who staffs each Function", ["business_function_staffing"], [], clearStaffingAssignments),
  db("function-checks", "Function checks", ["function_checks"], ["functionChecksRepository"], clearFunctionChecks),
  db("function-origins", "where each Function came from", ["function_origins"], ["functionOriginRepository"], clearFunctionOrigins),
  db("function-marks", "Function marks (locked, people-only, AI allowed)", ["function_marks"], ["functionMarkRepository"], clearFunctionMarks),
  db("ai-acceptance-seen", "when this terminal last showed AI workers' acceptances", ["ai_acceptance_seen"], ["aiAcceptanceSeenRepository"], clearAiAcceptanceSeen),
  db("terminal-only-marks", "\"sign off at the terminal only\" marks on business functions and work types", ["terminal_only_marks"], ["terminalOnlyMarkRepository"], clearTerminalOnlyMarks),
  db("drafts-for", '"drafts for" permissions', ["drafts_for"], ["draftsForRepository"], clearDraftsFor),
  db("hand-backs", "hand-backs", ["hand_backs"], ["handBackRepository"], clearHandBacks),
  db("tasks", "tasks, their next steps and who wrote each result", ["jobs", "next_actions", "task_authors"], ["jobRepository", "nextActionRepository", "taskAuthorRepository"], () => { clearJobs(); clearNextActions(); clearTaskAuthors(); }),
  db("human-tasks", "human tasks", ["human_tasks"], ["humanTaskRepository"], clearHumanTasks),
  db("hand-offs", "hand-offs", ["hand_offs", "hand_off_deliveries"], ["handOffRepository"], clearHandOffs),
  db("pass-ons", "pass-on rules", ["pass_on_rules", "pass_on_requests", "pass_on_deliveries", "route_chains"], ["passOnRepository"], clearPassOns),
  db("oversight", "fleet oversight rules and verdicts", ["function_oversight_rules", "function_oversight_state", "function_oversight_verdicts"], ["oversightRepository"], clearOversightGovernance),
  db("procedures", "signed Procedures", ["procedures"], ["procedureRepository"], clearProcedures),
  db("delegations", "delegations", ["delegations"], ["delegationRepository"], clearDelegationRequests),
  db("clients", "clients, terms, desks and assistant conversations", ["client_records", "client_terms", "client_desks", "assistant_conversations"], ["clientRepository"], clearClients),
  db("work", "work records and the work-change log", ["work_records", "work_changes"], ["workRepository", "workChangeRepository"], clearWork),
  db("practice-settings", "practice settings and work types", ["practice_settings"], ["practiceSettingRepository"], clearPracticeSettings),
  db("business-budgets", "cloud AI spend budgets", ["business_budgets"], ["budgetPolicyRepository"], clearBusinessBudgets),
  db("llm-usage-ledger", "recorded model token and cost history", ["llm_usage_ledger"], ["costLedgerRepository"], clearCostLedger),
  db("mcp-servers", "connected external tool servers (MCP)", ["mcp_servers"], ["mcpServerRepository"], clearMcpServers),
  db("mcp-write-executions", "recorded MCP write idempotency keys", ["mcp_write_executions"], ["mcpWriteExecutionRepository"], clearPersistedMcpWriteExecutions),
  db("artefacts", "artefacts", ["artefacts", "artefact_versions"], ["artefactRepository"], clearArtefacts),
  db("memory", "Operational Memory", ["operational_memory"], ["operationalMemoryRepository"], clearOperationalMemory),
  db("notifications", "notifications", ["notifications"], ["notificationRepository"], clearNotifications),
  db("worker-chat", "chat history", ["worker_chat_messages"], ["workerChatRepository"], clearAllWorkerChatMessages),
  // Dates and reminders.
  db("event-schedules", "dates and reminders (Event schedules)", ["event_schedules", "event_schedule_occurrences"], ["eventScheduleRepository"], clearEventSchedules),
  db("job-completion-rules", "follow-on rules", ["job_completion_event_rules", "job_completion_event_emissions"], ["jobCompletionEventRuleRepository"], clearJobCompletionEventRules),
  db("watched-folders", "watched folders", ["watched_folders", "watched_folder_files"], ["watchedFolderRepository"], clearWatchedFolders),
  db("policies", "Governance policies", ["policy_rules"], ["policyRepository"], clearPolicyRules),
  db("web-search-switches", "web search switches", ["web_search_switches"], ["webSearchSwitchRepository"], clearWebSearchSwitches),
  db("send-logs", "the logs of what was sent to clients and providers", ["work_sends", "provider_sends"], ["workSendRepository", "providerSendRepository"], () => { clearWorkSends(); clearProviderSends(); }),
  db("runtime-settings", "settings such as the chosen model", ["runtime_settings"], ["settingsRepository"], clearAllRuntimeSettings),
  // Phone sign-off set-ups and links.
  db("off-terminal-links", "phone sign-off links", ["off_terminal_links"], ["offTerminalLinkRepository"], clearOffTerminalLinks),
  db("off-terminal-path", "whether phone sign-off is on", ["off_terminal_path"], ["offTerminalPathRepository"], clearOffTerminalPath),
  db("verified-emails", "verified email addresses", ["verified_emails"], ["verifiedEmailRepository"], clearVerifiedEmails),
  db("passkeys", "phone sign-off set-ups (passkeys)", ["off_terminal_passkeys"], ["passkeyRepository"], clearPasskeys),
  db("real-person-test", "the recorded real-person test result", ["real_person_test"], ["realPersonTestRepository"], clearRealPersonTest),
  // Files in the data directory.
  file("event-log", "the full history (the Event log and Timeline)", ["runtimeEventRepository"], clearRuntimeEventStore),
  file("scheduled-jobs", "scheduled jobs", ["scheduledJobRepository"], () => { clearScheduledJobQueue(); clearPersistedScheduledJobs(); }),
  file("cron-jobs", "cron jobs", ["cronJobRepository"], clearCronJobs),
  file("dead-letter-queue", "the failed-job queue", ["deadLetterQueueRepository"], clearDeadLetterQueue),
  file("replay", "replay checkpoints and attestations", ["runtimeReplayCheckpointRepository", "runtimeReplayAttestationRepository"], () => { clearRuntimeReplayCheckpoint(); clearRuntimeReplayAttestations(); }),
  file("kernel-snapshot", "the kernel snapshot", [], () => deleteFileIfPresent(getKernelSnapshotFile())),
  // Only in this process.
  memory("kernel-events", "process events", clearEvents),
  db("workflows", "workflows and runs", ["saved_workflows"], ["workflowRepository"], () => { clearWorkflows(); clearRuns(); clearWorkflowRuns(); }),
  { ...memory("policy-audit", "the Governance decision log", clearPolicyAuditLog), repositories: ["policyAuditLogRepository"] },
  memory("sign-off-sessions", "open phone sign-off pages", () => { clearSignOffSessions(); clearTerminalUserSession(); }),
  memory("usage", "model and web search usage counters", () => { endWorkerChat(); resetModelRoutingUsage(); resetWebSearchSessionUsage(); }),
  {
    id: "api-secrets",
    words: "",
    store: "file",
    tables: [],
    repositories: ["apiSecretRepository"],
    decision: "keep",
    why: "No route writes it: the encrypted store has no fixed path and no caller, so there is nothing of Arturo's to clear.",
  },
];

/** The registry's plain words for the warning, in order. PURE. */
export function resetWords(): readonly string[] {
  return RESET_REGISTRY.filter((entry) => entry.decision === "clear" && entry.words).map((entry) => entry.words);
}

const MARKER = "reset-in-progress.json";

/** SIDE EFFECT: Reads the environment. */
export function resetMarkerPath(): string {
  return path.join(resolveRuntimeDataDirectory(), MARKER);
}

/**
 * Empties every store in the registry: the database in one transaction, then
 * the files and in-memory state. Does not restore the default Worker, write
 * the reset record or rotate the key; the caller does those in order.
 *
 * SIDE EFFECT: Deletes every record in the registry.
 */
export function clearRegistryStores(): void {
  const entries = RESET_REGISTRY.flatMap((entry) => (entry.decision === "clear" ? [entry] : []));
  runtimeDb.transaction(() => {
    for (const entry of entries.filter((one) => one.store === "database")) entry.clear();
  })();
  for (const entry of entries.filter((one) => one.store !== "database")) entry.clear();
}

/**
 * Says a wipe is under way, before the first store is cleared.
 *
 * SIDE EFFECT: Writes the marker file.
 */
export function writeResetMarker(marker: { readonly startedAt: number; readonly recordPath?: string }): void {
  writePrivateFileAtomic(resetMarkerPath(), JSON.stringify(marker));
}

/** SIDE EFFECT: Reads the marker file. */
export function readResetMarker(): { readonly startedAt: number; readonly recordPath?: string } | undefined {
  try {
    return JSON.parse(fs.readFileSync(resetMarkerPath(), "utf8"));
  } catch {
    return undefined;
  }
}

/** SIDE EFFECT: Deletes the marker file. */
export function removeResetMarker(): void {
  deleteFileIfPresent(resetMarkerPath());
}

/**
 * Clears the registry and puts back the default operator Worker, as today.
 * Tests and the wipe use this; it has no owner check of its own, so nothing
 * that a person or a plan can type reaches it except through resetFlow.ts.
 *
 * SIDE EFFECT: Deletes every record in the registry.
 */
export function clearEverything(): void {
  clearRegistryStores();
  initializeDefaultWorkers();
}
