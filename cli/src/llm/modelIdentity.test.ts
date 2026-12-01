import { describe, expect, it } from "vitest";

import { modelFamily, resolveModelIdentity, sameModelIdentity } from "./modelIdentity";

describe("model identity (provider and family)", () => {
  it("treats two sizes or tags of one local family as the same model, and a different family as different", () => {
    const small = resolveModelIdentity({ model: "llama3.1:8b" });
    const large = resolveModelIdentity({ model: "llama3.1:70b" });
    const tagged = resolveModelIdentity({ model: "llama3.1:latest" });
    const other = resolveModelIdentity({ model: "llama3.2:latest" });
    expect(small).toMatchObject({ provider: "ollama", family: "llama3.1" });
    expect(large).toMatchObject({ provider: "ollama", family: "llama3.1" });
    expect(sameModelIdentity(small!, large!)).toBe(true);
    expect(sameModelIdentity(small!, tagged!)).toBe(true);
    expect(sameModelIdentity(small!, other!)).toBe(false);
  });

  it("resolves catalog ids, aliases and dated cloud builds, not the label alone", () => {
    expect(resolveModelIdentity({ model: "llama3.2" })?.provider).toBe("ollama");
    expect(resolveModelIdentity({ model: "gpt-4o-2024-08-06" })).toMatchObject({ provider: "openai", family: "gpt-4o" });
    expect(resolveModelIdentity({ model: "claude-sonnet-5" })?.provider).toBe("anthropic");
    const local = resolveModelIdentity({ model: "local" }, { ARTURO_LLM_MODEL: "qwen2.5:7b" });
    expect(local).toMatchObject({ provider: "ollama", family: "qwen2.5" });
    expect(modelFamily("gpt-4o-mini")).toBe("gpt-4o-mini");
    expect(sameModelIdentity(
      resolveModelIdentity({ model: "gpt-4o" })!,
      resolveModelIdentity({ model: "gpt-4o-mini" })!
    )).toBe(false);
  });

  it("uses the recorded provider when one is given, and stays unresolved when neither provider nor family can be told", () => {
    expect(resolveModelIdentity({ model: "custom-weights", provider: "ollama" })).toMatchObject({
      provider: "ollama",
      family: "custom-weights",
    });
    expect(resolveModelIdentity({ model: "mystery-weights" })).toBeUndefined();
    expect(resolveModelIdentity({ model: "  " })).toBeUndefined();
    expect(resolveModelIdentity({})).toBeUndefined();
  });
});
