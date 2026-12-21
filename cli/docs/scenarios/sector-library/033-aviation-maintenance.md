# Sector appendix card — Aviation maintenance planning

> **Sector appendix card.** This is a sector example, not a distinct lesson
> and not a full guide. It was old Scenario 033 before the December 2026
> reduction. Learn the mechanism in the core scenario first.

**Sector:** Aviation maintenance

**Core lesson it skins:** [Scenario 008 — delegation](<../Scenario 008 — Therapeutic target assessment.md>), [Scenario 006 — gated analysis](<../Scenario 006 — Manufacturing QA Reject then Approve.md>), [Scenario 009 — licensed decision](<../Scenario 009 — Retail Feature Assessment.md>).

## Fake-data setup and prompt

Use fake Skyline Maintenance, with Maintenance Planning and Reliability Analysis Functions and a named Licensed Engineer. Add a require-approval rule. Delegate analysis of a synthetic rising unscheduled-removal trend: evidence, high-level causes, manuals and data to consult.

## Boundary checklist

- Synthetic only. No maintenance system, database or manuals are linked.
- State no maintenance action and clear nothing for flight.
- Investigate against manual and reliability data before action.
- No component flies until a licensed engineer signs the record.

## Safe completion condition

Analysis was delegated and gated, engineer recorded what to verify, and nothing was cleared for flight.
