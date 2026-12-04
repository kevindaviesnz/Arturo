import { describe, expect, it } from "vitest";
import {
  createLineInterfacePalette,
  formatLineInterfaceBanner,
  formatLineInterfaceDisplayEntry,
  formatLineInterfaceEntry,
  formatLineInterfaceText,
  formatModuleExitLine,
  formatPromptDisplay,
  resolveLineInterfaceTheme,
} from "./lineInterface";

describe("lineInterface", () => {
  it("removes Blessed markup without changing copyable content", () => {
    expect(formatLineInterfaceText('{cyan-fg}Function {bold}job-1{/bold}{/cyan-fg}')).toBe("Function job-1");
    // A supplied JSON document is not markup. Its objects were being deleted.
    const json = '{ "popularity": {"metric": "youtube_views", "value": 484000}, "examples": [{"url": "https://www.youtube.com/watch?v=yv1"}] }';
    expect(formatLineInterfaceText(`{gray-fg}${json}{/gray-fg}`)).toBe(json);
  });

  it("formats scrollback-friendly success and failure entries", () => {
    expect(formatLineInterfaceEntry({ actor: "Arturo", label: "Function created", body: "ID: job-1" }))
      .toBe("◆ Function created\nID: job-1");
    expect(formatLineInterfaceEntry({ actor: "Arturo", label: "Staffing plan failed", body: "Invalid plan" }))
      .toBe("× Staffing plan failed\nInvalid plan");
    expect(formatLineInterfaceEntry({ actor: "", label: "", body: "ID: job-1" }))
      .toBe("◆ Task detail\nID: job-1");
  });

  it("formats a borderless Arturo header", () => {
    const banner =
      formatLineInterfaceBanner(
        80
      );

    expect(banner).toContain("◆  A  R  T  U  R  O");
    expect(banner).toContain("THE OPERATING SYSTEM FOR AI-NATIVE COMPANIES");
    expect(banner).toContain("/overview to begin");
    expect(banner).not.toMatch(/[╭╮╰╯│├┤]/);
  });

  it("keeps the header inside a narrow terminal", () => {
    const lines =
      formatLineInterfaceBanner(
        40
      ).split("\n");

    expect(lines.every((line) => line.length <= 40)).toBe(true);
    expect(lines.some((line) => line.includes("A  R  T  U  R  O"))).toBe(true);
    expect(lines.some((line) => line.includes("AI-NATIVE COMPANY OS"))).toBe(true);
  });

  it("formats the complete command output hierarchy", () => {
    expect(
      formatLineInterfaceDisplayEntry({
        actor: "Arturo",
        label: "Enterprise created",
        body: [
          "Enterprise created.",
          "",
          "  Name:        Koru Toys",
          "  Status:      active",
        ].join("\n"),
      })
    ).toBe([
      "◆ Enterprise created",
      "Name          Koru Toys",
      "Status        active",
    ].join("\n"));
  });

  it("keeps values in one column when labels differ in length", () => {
    const lines = formatLineInterfaceDisplayEntry({
      actor: "Arturo",
      label: "Function",
      body: [
        "  Name:                     Curriculum Development",
        "  Objective:                Teach through play",
        "  Staffed Worker capability: analysis",
      ].join("\n"),
    }).split("\n");

    const valueColumns = [
      lines[1].indexOf("Curriculum Development"),
      lines[2].indexOf("Teach through play"),
      lines[3].indexOf("analysis"),
    ];

    expect(new Set(valueColumns).size).toBe(1);
  });

  it("formats numbered rows and Markdown without visible markup", () => {
    expect(
      formatLineInterfaceDisplayEntry({
        actor: "Arturo",
        label: "Business Functions",
        body: [
          "Business Functions",
          "",
          "1. Resource Development",
          "2. **Curriculum Development**",
        ].join("\n"),
      })
    ).toBe([
      "◆ Business Functions",
      "1. Resource Development",
      "2. Curriculum Development",
    ].join("\n"));
  });

  it("selects light and dark palettes from terminal settings", () => {
    expect(
      resolveLineInterfaceTheme({
        ARTURO_TERMINAL_THEME: "light",
      })
    ).toBe("light");
    expect(
      resolveLineInterfaceTheme({
        ARTURO_TERMINAL_THEME: "dark",
      })
    ).toBe("dark");
    expect(
      resolveLineInterfaceTheme({
        COLORFGBG: "0;15",
      })
    ).toBe("light");
    expect(
      resolveLineInterfaceTheme({
        COLORFGBG: "15;0",
      })
    ).toBe("dark");
    expect(
      resolveLineInterfaceTheme({})
    ).toBe("adaptive");
  });

  it("uses the terminal foreground for body text in every theme", () => {
    expect(
      createLineInterfacePalette(
        "dark"
      ).text
    ).toBe("\u001b[39m");
    expect(
      createLineInterfacePalette(
        "light"
      ).text
    ).toBe("\u001b[39m");
    expect(
      createLineInterfacePalette(
        "adaptive"
      ).text
    ).toBe("\u001b[39m");
  });

  it("renders a distinct background pill, glyph, step counter, left rail, and exit cue", () => {
    const dark = createLineInterfacePalette("dark");
    const modulePresentation = {
      mode: "module" as const,
      glyph: "▸",
      badge: "task signoff",
      step: { current: 2, total: 2 },
      hint: "Esc to exit",
    };

    const colouredPrompt = formatPromptDisplay(modulePresentation, dark, true);
    expect(colouredPrompt).toContain(dark.modulePill);
    expect(colouredPrompt).toContain(" ▸ TASK SIGNOFF · 2/2 ");
    expect(colouredPrompt).toContain("(Esc to exit)");

    const plainPrompt = formatPromptDisplay(modulePresentation, dark, false);
    expect(plainPrompt).toContain("[▸ TASK SIGNOFF · 2/2]");
    expect(plainPrompt).not.toContain("\u001b[");

    const moduleCard = formatLineInterfaceDisplayEntry(
      { actor: "Arturo", label: "Who is signing off task-25?", body: "  1. Kevin Davies" },
      modulePresentation,
      true,
      dark
    );
    expect(moduleCard).toContain("┃");
    expect(moduleCard).toContain(dark.modulePill);
    expect(moduleCard).toContain(" ▸ TASK SIGNOFF · 2/2 ");
    expect(moduleCard).toContain("Who is signing off task-25?");

    // NO_COLOR / non-TTY omits the rail so screen readers stay uncluttered.
    const plainCard = formatLineInterfaceDisplayEntry(
      { actor: "Arturo", label: "Who is signing off task-25?", body: "  1. Kevin Davies" },
      modulePresentation,
      false,
      dark
    );
    expect(plainCard).not.toContain("┃");

    expect(formatModuleExitLine(modulePresentation, { mode: "idle" }, false, dark)).toBe(
      "← Exited TASK SIGNOFF · back at Arturo"
    );
    expect(
      formatModuleExitLine(
        { mode: "chat", glyph: "◌", badge: "chat: Nature Fact Checker" },
        { mode: "idle" },
        false,
        dark
      )
    ).toBe("← Left CHAT: NATURE FACT CHECKER · back at Arturo");
    expect(formatModuleExitLine(modulePresentation, modulePresentation, false, dark)).toBeUndefined();
  });

  it("meets WCAG 2.1 AA (>= 4.5:1) contrast on every mode pill across dark, light, and adaptive palettes", () => {
    const channel = (c: number): number => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const luminance = ([r, g, b]: [number, number, number]): number =>
      0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const parsePillRgb = (ansiSeq: string): [[number, number, number], [number, number, number]] => {
      const bg = ansiSeq.match(/\u001b\[48;2;(\d+);(\d+);(\d+)m/);
      const fg = ansiSeq.match(/\u001b\[38;2;(\d+);(\d+);(\d+)m/);
      expect(bg).not.toBeNull();
      expect(fg).not.toBeNull();
      return [
        [Number(bg![1]), Number(bg![2]), Number(bg![3])],
        [Number(fg![1]), Number(fg![2]), Number(fg![3])],
      ];
    };
    const contrast = (a: [number, number, number], b: [number, number, number]): number => {
      const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (l1 + 0.05) / (l2 + 0.05);
    };

    for (const theme of ["dark", "light", "adaptive"] as const) {
      const palette = createLineInterfacePalette(theme);
      for (const pill of [palette.modulePill, palette.chatPill, palette.securityPill]) {
        const [bg, fg] = parsePillRgb(pill);
        expect(contrast(bg, fg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
