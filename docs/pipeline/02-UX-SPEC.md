# UX Specification — Arturo v0.7.0 (Cost Controls & Plain-English Spend Governance)

**Date:** 16 December 2026
**Author:** Senior UX Designer (Team Lead Pipeline — Stage 2)
**Input BRD:** `docs/pipeline/01-BRD.md`
**Target Audience:** Solo professionals (lawyers, accountants, consultants) running Arturo locally — mostly on free local Ollama, with optional paid cloud models (Claude, GPT, Gemini) on approved businesses.
**Status:** Ready for User Approval (Stage 2 Gate)

---

### 1. Pain Point Analysis

Cost controls fail solo professionals in three predictable ways (Nielsen's *Match between system and the real world*, *Aesthetic and minimalist design*, and *Help users recognize, diagnose, and recover from errors*):

1. **Billing-math overload:** Showing raw "input/output token pricing per 1,000,000 tokens" forces a busy solo lawyer to do mental arithmetic between client calls. They care about simple answers: *"How much have I spent today and this month, how much is left, and will Arturo stop before I overspend?"*
2. **Noise for local-only users:** Most solo users run local Ollama (`$0.00`) by default. Showing empty `$0.00 / no limit` budget dashboards on `/overview` adds cognitive clutter and falsely implies they are spending money.
3. **Mysterious stops when a budget cap or approval threshold hits:** If a paid cloud Task stops with a terse error (`Budget exceeded`), users cannot tell whether they hit their daily limit, hit their monthly limit, triggered a per-Task approval pause, or hit a tampered budget rule — or what single command fixes it.

---

### 2. Design Recommendations

1. **Guided, Plain-English `/budget` Command & Receipt (US-2):**
   - Keep `/budget` calm and scannable at ~12-year-old reading level, always labelling figures clearly as estimates:
     - **Status (`/budget`):**
       ```text
       ◆ Cloud AI budget
       Business          Harbour Legal
       Today             $0.18 of $5.00 daily limit (estimated USD)
       This month        $1.42 of $25.00 monthly limit (estimated USD)
       Ask first over    $1.00 per task
       Local AI          Free ($0.00 on this computer — never counts toward budget)

       Update budget     /budget set --daily 5 --monthly 25 --approval-over 1
       Remove limits     /budget clear
       ```
     - **Interactive guided mode (bare `/budget` when TTY and owner):** Offer a simple 1–2–3 menu below the status (`1. Set or change spend limits`, `2. Remove spend limits`, `q to keep as-is`) so owners never have to memorize flags, while still supporting one-line `/budget set --daily ... --monthly ... --approval-over ...` for scripts and power users.
     - **Non-owner or non-interactive:** Show the exact read-only status above and plainly explain `Only the business owner can change spend limits.` (or `Open an interactive terminal or pass --daily/--monthly to update limits.`).

2. **Quiet-When-Local `/overview` & Action-First `/governance` and `/task inspect` Lines (US-1, US-3, US-4, US-5):**
   - **`/overview`:** Stay completely silent about budgets when a business runs local Ollama only or has <80% spend used. Only expand a single plain-text line under `◆ Safety` when actionable:
     - Approaching cap (>=80%): `[NOTE] Cloud AI spend is at 84% of your monthly limit ($21.00 / $25.00 estimated) — run /budget.`
     - Cap reached (100%): `[BLOCKED] Cloud AI daily limit reached ($5.00 / $5.00 estimated) — switch to local AI with /model or adjust /budget.`
     - Tampered budget row: `[ALERT] Cloud AI budget rule failed tamper check — paid cloud models are blocked. Run /budget as the owner.`
   - **`/governance`:** Always show one concise, honest line:
     - Local-only / no cloud spend or cap: `Cloud budget:      Local only (no cloud spend)`
     - Active cap & healthy: `Cloud budget:      $1.42 / $25.00 this month · $0.18 / $5.00 today (estimated USD)`
     - Tampered: `Cloud budget:      [ALERT] Budget rule failed tamper check — paid cloud calls blocked.`
   - **`/task inspect <id>`:** Add one scannable cost line right under `Governance`:
     - Cloud call recorded: `Estimated cost     $0.02 (1,420 tokens via claude-sonnet-5 — estimate only)`
     - Local model call: `Estimated cost     $0.00 (local model on this computer)`

3. **Two-Step Recovery Copy on Budget Blocks & Per-Task Approval Holds (US-3, US-4):**
   - **Pre-call cap block (`generateWithConfiguredLlm`):** Always state *which* cap was hit, the dollar numbers, and the exact two recovery paths:
     `[BLOCKED] This cloud AI call (estimated $0.12) would push Harbour Legal over its $5.00 daily limit ($4.95 spent today). Nothing was sent. Switch to a free local model with /model, or ask the owner to update /budget.`
   - **Per-Task approval threshold hold (`jobGovernance.ts`):** Explain clearly in plain words why the Task paused:
     `Held for approval: estimated cloud AI cost ($1.25) is at or above your $1.00 per-task limit. Check with /approvals and approve with /approve <task-id> if you want to run it.`

---

### 3. Edge Case & Accessibility Concern

**Color-Only Spend Warnings & Estimate Honesty (WCAG 1.4.1 — Use of Color, `NO_COLOR=1`, and Financial Trust):**
Never use yellow/red terminal ANSI colors alone to convey "near budget", "budget reached", or "budget tampered". Every threshold or refusal message MUST lead with an explicit plain-text marker (`[NOTE]`, `[BLOCKED]`, or `[ALERT]`), emit zero ANSI escape sequences into stored records or logs, and format currency cleanly to two decimal places (showing `<$0.01` for tiny non-zero cloud calls so a `$0.0004` call never misleads the user into thinking a paid cloud call was `$0.00` free!). Every dollar figure must include `estimated` / `estimate only` so no user mistakes local catalog math for an official Anthropic, OpenAI, or Google invoice.
