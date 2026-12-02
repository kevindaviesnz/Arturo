import { describe, expect, it } from "vitest";
import { createSlashCommandCompleter, resolvePromptBadge } from "./uiPromptState";

describe("resolvePromptBadge", () => {
  it("returns undefined for the default idle prompt", () => {
    expect(resolvePromptBadge({})).toBeUndefined();
  });

  it("prioritizes hidden secret prompts above setup and guided flows", () => {
    expect(
      resolvePromptBadge({
        ownerPromptKind: "recovery-code",
        setupActive: true,
        guidedFlowOpen: true,
      })
    ).toBe("recovery code (hidden)");

    expect(
      resolvePromptBadge({
        ownerPromptKind: "password",
        setupActive: true,
        guidedFlowOpen: true,
      })
    ).toBe("password (hidden)");

    expect(
      resolvePromptBadge({
        ownerPromptKind: "owner-name",
        guidedFlowOpen: true,
      })
    ).toBe("sign-in");
  });

  it("shows setup, chat worker, and guided badges in order", () => {
    expect(resolvePromptBadge({ setupActive: true, guidedFlowOpen: true })).toBe("setup");
    expect(resolvePromptBadge({ activeChatWorker: "Legal Researcher", guidedFlowOpen: true })).toBe(
      "chat:Legal Researcher"
    );
    expect(resolvePromptBadge({ guidedFlowOpen: true })).toBe("guided");
  });
});

describe("createSlashCommandCompleter", () => {
  const complete = createSlashCommandCompleter([
    "/overview",
    "/owner-change",
    "/owner-password",
    "/help",
    "/task",
  ]);

  it("ignores non-slash input so plain prose and secrets are never completed", () => {
    expect(complete("my-secret-password")).toEqual([[], "my-secret-password"]);
    expect(complete("")).toEqual([[], ""]);
  });

  it("completes primary slash command prefixes", () => {
    expect(complete("/owner")).toEqual([["/owner-change", "/owner-password"], "/owner"]);
    expect(complete("/ov")).toEqual([["/overview"], "/ov"]);
  });

  it("completes first-level subcommands after a space", () => {
    expect(complete("/owner-change rec")).toEqual([
      ["/owner-change recover", "/owner-change recover-cancel", "/owner-change recover-complete"],
      "/owner-change rec",
    ]);
    expect(complete("/help ")).toEqual([["/help full", "/help all"], "/help "]);
    expect(complete("/governance ")).toEqual([["/governance policy"], "/governance "]);
  });

  it("stops completing after a second space", () => {
    expect(complete("/owner-change recover --")).toEqual([[], "/owner-change recover --"]);
  });
});
