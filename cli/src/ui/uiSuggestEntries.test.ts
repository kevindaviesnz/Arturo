import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingTaskSuggestions,
  formatSuggestionFailureBody,
  formatTaskSuggestions,
  handleUiSuggestCommand,
  handleUiSuggestConfirmation,
  parseSuggestionSelection,
  readPendingTaskSuggestions,
  SUGGESTION_ATTEMPTS,
} from "./uiSuggestEntries";
import { clearEnterprises, createAndSaveEnterprise } from "../enterprise/enterpriseStore";
import { clearBusinessFunctionDefinitions, createAndSaveBusinessFunctionDefinition } from "../business/businessFunctionDefinitionStore";
import { clearPracticeSettings } from "../work/practiceSetting";
import * as llmClient from "../llm/llmClient";

const suggestions = [
  { title: "Draft a letter", outcome: "Draft it.", reason: "Needed.", recurring: false, requiredInputs: [] },
  { title: "Review a contract", outcome: "Review it.", reason: "Risk.", recurring: true, requiredInputs: ["the contract to review"] },
  { title: "Summarise a file", outcome: "Summarise it.", reason: "Speed.", recurring: false, requiredInputs: [] },
];

describe("formatTaskSuggestions", () => {
  it("numbers suggestions so a subset can be chosen", () => {
    const body = formatTaskSuggestions("Client Intake", suggestions);

    expect(body).toContain("1. Draft a letter");
    expect(body).toContain("2. Review a contract");
    expect(body).toContain("3. Summarise a file");
  });

  it("marks recurring work", () => {
    expect(formatTaskSuggestions("Client Intake", suggestions)).toContain(
      "Review a contract  (recurring)"
    );
  });

  it("keeps the model-output caveat visible", () => {
    expect(formatTaskSuggestions("Client Intake", suggestions)).toContain(
      "unverified model suggestions"
    );
  });

  it("explains every reply the operator can give, numbers first", () => {
    const body = formatTaskSuggestions("Client Intake", suggestions);

    // The numbered form is what the list above it invites, so it leads. Every
    // other prompt in the product ends with cancel, and this one used to
    // accept only "no".
    expect(body).toContain("1,3");
    expect(body).toContain("yes for all");
    expect(body).toContain("cancel for none");
  });
});

describe("parseSuggestionSelection", () => {
  it("treats yes as every suggestion", () => {
    expect(parseSuggestionSelection("yes", 3)).toEqual([0, 1, 2]);
  });

  it("treats no as none", () => {
    expect(parseSuggestionSelection("no", 3)).toBe("none");
  });

  it("accepts cancel, the word every other prompt takes", () => {
    expect(parseSuggestionSelection("cancel", 3)).toBe("none");
    expect(parseSuggestionSelection("CANCEL", 3)).toBe("none");
  });

  it("parses a comma-separated subset into zero-based indexes", () => {
    expect(parseSuggestionSelection("1,3", 3)).toEqual([0, 2]);
  });

  it("tolerates spacing in the list", () => {
    expect(parseSuggestionSelection(" 2 , 3 ", 3)).toEqual([1, 2]);
  });

  it("removes duplicates so a Task is not created twice", () => {
    expect(parseSuggestionSelection("2,2", 3)).toEqual([1]);
  });

  it("rejects a selection entirely outside the range", () => {
    expect(parseSuggestionSelection("9", 3)).toBe("invalid");
  });

  it("rejects unrelated text so other handlers can try it", () => {
    expect(parseSuggestionSelection("what does this mean?", 3)).toBe("invalid");
  });
});

describe("formatSuggestionFailureBody", () => {
  it("offers a direct route when the model replied but was unusable", () => {
    const body = formatSuggestionFailureBody(
      new Error("Unexpected non-whitespace character after JSON at position 352"),
      "invoicing"
    );

    expect(body).toContain(`replied ${SUGGESTION_ATTEMPTS} times`);
    expect(body).toContain('/task create "<what you want done>" --function "invoicing"');
    expect(body).not.toContain("Check that it is running");
  });

  it("blames the provider only when it could not be reached", () => {
    const body = formatSuggestionFailureBody(
      new Error("connect ECONNREFUSED 127.0.0.1:11434"),
      "invoicing"
    );

    expect(body).toContain("could not reach the model provider");
    expect(body).not.toContain("/task create");
  });
});

describe("handleUiSuggestConfirmation work-type pick", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearPendingTaskSuggestions();
    clearBusinessFunctionDefinitions();
    clearPracticeSettings();
    clearEnterprises();
  });

  it("asks the person to pick a work type after selecting suggestions, then passes --type to createTask", async () => {
    const enterprise = createAndSaveEnterprise({
      name: "AI Venture Capital",
      mission: "Provide funding for AI startups.",
    });
    createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:startup-id`,
      enterpriseId: enterprise.id,
      label: "Startup Identification",
      objective: "Identify and evaluate AI startups.",
    });

    vi.spyOn(llmClient, "generateWithConfiguredLlm").mockResolvedValue({
      response: JSON.stringify({
        suggestions: [
          {
            title: "Evaluate AI Startup Criteria",
            outcome: "Develop evaluation criteria for AI startups.",
            reason: "Needed for screening.",
            recurring: false,
            requiredInputs: [],
          },
          {
            title: "List Potential Startups",
            outcome: "Draft a screening checklist for new AI startups.",
            reason: "Regular pipeline.",
            recurring: true,
            requiredInputs: [],
          },
        ],
      }),
      model: "test-model",
    } as Awaited<ReturnType<typeof llmClient.generateWithConfiguredLlm>>);

    const suggested = await handleUiSuggestCommand(undefined, undefined);
    expect(suggested.label).toBe("Suggested Tasks");
    expect(readPendingTaskSuggestions()?.suggestions).toHaveLength(2);

    const createdCalls: Array<readonly string[]> = [];
    const fakeCreate = (args: readonly string[]) => {
      createdCalls.push(args);
      return { actor: "Arturo" as const, label: "Task created", body: args[0] ?? "" };
    };

    // Step 1: accept all suggestions -> asks for work type instead of failing with missing --type
    const typePrompt = handleUiSuggestConfirmation("yes", fakeCreate);
    expect(typePrompt).toHaveLength(1);
    expect(typePrompt?.[0].label).toBe("Work type");
    expect(typePrompt?.[0].body).toContain("What kind of work is this?");
    expect(createdCalls).toHaveLength(0);

    // "back" returns to the suggestion list
    const back = handleUiSuggestConfirmation("back", fakeCreate);
    expect(back?.[0].label).toBe("Suggested Tasks");
    expect(readPendingTaskSuggestions()?.selectedIndexes).toBeUndefined();

    // Pick just #1, then choose "general" work type
    const typePromptAgain = handleUiSuggestConfirmation("1", fakeCreate);
    expect(typePromptAgain?.[0].label).toBe("Work type");

    const created = handleUiSuggestConfirmation("general", fakeCreate);
    expect(created).toHaveLength(1);
    expect(created?.[0].label).toBe("Task created");
    expect(createdCalls).toEqual([[
      "Develop evaluation criteria for AI startups.",
      "--function",
      "Startup Identification",
      "--type",
      "general",
    ]]);
    expect(readPendingTaskSuggestions()).toBeUndefined();
  });

  it("discards pending suggestions cleanly when cancelled at the work-type step", async () => {
    const enterprise = createAndSaveEnterprise({ name: "AI Venture Capital" });
    createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:startup-id`,
      enterpriseId: enterprise.id,
      label: "Startup Identification",
      objective: "Identify AI startups.",
    });

    vi.spyOn(llmClient, "generateWithConfiguredLlm").mockResolvedValue({
      response: JSON.stringify({
        suggestions: [
          {
            title: "Evaluate Criteria",
            outcome: "Develop evaluation criteria.",
            reason: "Screening.",
            recurring: false,
            requiredInputs: [],
          },
        ],
      }),
      model: "test-model",
    } as Awaited<ReturnType<typeof llmClient.generateWithConfiguredLlm>>);

    await handleUiSuggestCommand(undefined, undefined);
    const fakeCreate = vi.fn();
    const askType = handleUiSuggestConfirmation("yes", fakeCreate);
    expect(askType?.[0].label).toBe("Work type");

    const cancelled = handleUiSuggestConfirmation("cancel", fakeCreate);
    expect(cancelled?.[0].label).toBe("No Tasks created");
    expect(fakeCreate).not.toHaveBeenCalled();
    expect(readPendingTaskSuggestions()).toBeUndefined();
  });

  it("refuses once cleanly when a locked work type like Something else is picked", async () => {
    const enterprise = createAndSaveEnterprise({ name: "AI Venture Capital" });
    createAndSaveBusinessFunctionDefinition({
      id: `${enterprise.id}:startup-id`,
      enterpriseId: enterprise.id,
      label: "Startup Identification",
      objective: "Identify AI startups.",
    });

    vi.spyOn(llmClient, "generateWithConfiguredLlm").mockResolvedValue({
      response: JSON.stringify({
        suggestions: [
          { title: "One", outcome: "First task.", reason: "R1.", recurring: false, requiredInputs: [] },
          { title: "Two", outcome: "Second task.", reason: "R2.", recurring: false, requiredInputs: [] },
        ],
      }),
      model: "test-model",
    } as Awaited<ReturnType<typeof llmClient.generateWithConfiguredLlm>>);

    await handleUiSuggestCommand(undefined, undefined);
    const fakeCreate = vi.fn();
    handleUiSuggestConfirmation("yes", fakeCreate);
    const refused = handleUiSuggestConfirmation("something-else", fakeCreate);
    expect(refused).toHaveLength(1);
    expect(refused?.[0].label).toBe("Refused");
    expect(refused?.[0].body).toContain("Something else work is locked");
    expect(fakeCreate).not.toHaveBeenCalled();
  });
});
