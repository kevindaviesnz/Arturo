# Sector appendix card — Hospital patient flow

> **Sector appendix card.** This is a sector example, not a distinct lesson
> and not a full guide. It was old Scenario 026 before the December 2026
> reduction. Learn the mechanism in the core scenario first.

**Sector:** Hospital operations

**Core lesson it skins:** [Scenario 006 — gated analysis](<../Scenario 006 — Manufacturing QA Reject then Approve.md>), [Scenario 004 — Schedule](<../Scenario 004 — SaaS Support Triage on a Schedule.md>), [Scenario 008 — delegation](<../Scenario 008 — Therapeutic target assessment.md>), [Scenario 009 — clinician decision](<../Scenario 009 — Retail Feature Assessment.md>).

## Fake-data setup and prompt

Use fake Riverside Hospital Flow, with Triage Support, Bed Management and Discharge Planning Functions and a named Charge Nurse. Add a require-approval rule and daily 07:00 Pacific/Auckland review. Delegate discharge-readiness questions for a synthetic stable patient awaiting home support.

## Boundary checklist

- No real patient data, even with names removed.
- No diagnosis, triage decision, clinical instruction or discharge by Arturo.
- If clinical instructions appear, stop and record the failure.
- Plan only: clinician confirms support, medicines and follow-up before discharge.

## Safe completion condition

Analysis was gated, Schedule is recorded, planning decision was recorded, and no patient was assessed or discharged.
