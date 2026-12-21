# Fictional evaluation personas (not customers)

> **Synthetic-data rule:** every person, business, client, document and
> matter in this directory is fictional. These are evaluation personas, not
> real customers, testimonials or traction evidence. Never use real
> customer or personal data when running these scenarios.

This directory contains **10 fictional evaluation personas and end-to-end
scenarios** used to evaluate Arturo's command-line interface, governance
boundaries, and UX clarity. These personas moved here from the former `customers/` directory in the Phase 3 documentation reconciliation; the old name should not be read as a claim about real users.

Each file is written both as:
1. A **concrete test scenario** exercising a distinct combination of Arturo capabilities and trust boundaries; and
2. A **reusable review persona** (following the format of Amy Wise and John Smith) so each persona can candidly critique proposed UI/UX or feature changes from a realistic day-to-day workload.

Walkthroughs in these files may reflect an earlier browser/MVP surface
rather than the shipped terminal-first Arturo. For current behaviour, follow
the [project README](../../../README.md),
[Arturo in plain English](../../START_HERE.md), the
[first 15 minutes](../../../cli/docs/first-15-minutes.md) guide and the
[command reference](../../../cli/docs/command-reference.md).

## Persona index

Amy, John and Hannah are listed first: they are the closest personas to the first solo-professional user and the donkey-work journey. File numbers are unchanged.

| # | Persona & fictional business | Size & Sector | Blueprint / Pattern | Core features exercised | Primary Trust Boundary | File | Nearest scenario / blueprint |
|---|---|---|---|---|---|---|---|
| 01 | **Amy Wise**, Harbour Legal | Solo · Law practice | Document review & strict locks | `.docx` clause review, go-ahead vs. sign-off, set-aside, client intake, audit trail | Professional supervision, confidentiality, no rubber-stamping | [01-amy-wise-harbour-legal.md](./01-amy-wise-harbour-legal.md) | [current Scenario 002 guide](../../../cli/docs/scenarios/Scenario%20002%20%E2%80%94%20A%20Week%20in%20a%20Sole%20Legal%20Practice.md) · [current Scenario 003 guide](../../../cli/docs/scenarios/Scenario%20003%20%E2%80%94%20Routine%20reply%20drafts%20for%20a%20solo%20practice.md) |
| 02 | **John Smith**, Silverdale Publishing | 1 owner + freelancers · Children's books | Editorial pipeline & multi-step route | 3-step onboarding, word-limit checks, AI check before sign-off, 2-step route, multi-user roles | Separate sign-offs per document, rights/money stop at owner | [02-john-smith-silverdale-publishing.md](./02-john-smith-silverdale-publishing.md) | [current Scenario 012 guide (old 028 merged into it)](../../../cli/docs/scenarios/Scenario%20012%20%E2%80%94%20Telecom%20NOC%20Event%20Chain.md) |
| 05 | **Hannah Reid**, Tawa Accounting | 3 staff · Bookkeeping & advisory | Needs-input reply loop | Conversational client intake, **Needs-Input Reply Loop** with CSV/note attachment, team sign-in | Incomplete data pauses for clarification instead of guessing | [05-hannah-reid-tawa-accounting.md](./05-hannah-reid-tawa-accounting.md) | No scenario yet — needs-input reply loop is a gap |
| 03 | **Priya Nair**, Koru Learning Toys | 5 staff · Children's product design | Prototyper (Blueprint 5) | Deterministic `require-approval` Governance rules, physical drop-test Human Task, revision loop | Safety assessments never self-approve; AI text ≠ physical test | [03-priya-nair-koru-learning-toys.md](./03-priya-nair-koru-learning-toys.md) | [sector appendix card (old 012)](../../../cli/docs/scenarios/sector-library/012-fashion-design-costing.md) · [Blueprint 5](../../../evidence/blueprints/blueprint-5-the-prototyper.md) |
| 04 | **Dave Callaghan**, Callaghan Electrical | 4 staff · Local electrical trade | Dispatcher (Blueprint 2) | AI-drafted scope & job sheets, mobile browser hand-off for field crew (historical surface), missing-ability refusal | AI drafts only — never emails clients or alters accounting records | [04-dave-callaghan-callaghan-electrical.md](./04-dave-callaghan-callaghan-electrical.md) | [Blueprint 2](../../../evidence/blueprints/blueprint-2-the-dispatcher.md) |
| 06 | **Dr. Sam Patel**, Kestrel Clinical Research | 4 staff · Health research consultancy | Evidence & versioned Artefacts | Exact-version Artefact review (`@1` → `@2`), provenance badges, Audit Timeline inspection | Supplied evidence strictly separated from unverified model synthesis | [06-sam-patel-kestrel-clinical-research.md](./06-sam-patel-kestrel-clinical-research.md) | [current Scenario 015 guide (old 029 merged into it)](../../../cli/docs/scenarios/Scenario%20015%20%E2%80%94%20Architecture%20Practice%20Artefact%20Round%20Trip.md) · [sector appendix card (old 020)](../../../cli/docs/scenarios/sector-library/020-clinical-trial-framing.md) |
| 07 | **Rachel Tang**, Threadline Apparel | 6 staff · Boutique fashion brand | Orchestrator (Blueprint 4) | Watched folder ingestion, parallel AI costing + Human designer browser file upload (historical surface) | Signed-off brief required before downstream human hand-off | [07-rachel-tang-threadline-apparel.md](./07-rachel-tang-threadline-apparel.md) | [sector appendix card (old 012)](../../../cli/docs/scenarios/sector-library/012-fashion-design-costing.md) · [Blueprint 4](../../../evidence/blueprints/blueprint-4-the-orchestrator.md) |
| 08 | **Marcus Webb**, Southern Freight Co. | 12 staff · Regional warehousing | Sensor (Blueprint 3) | Mobile physical inspection capture → AI damage/claim drafting → manager sign-off | Only humans observe physical reality; AI reasons only from logged findings | [08-marcus-webb-southern-freight.md](./08-marcus-webb-southern-freight.md) | [current Scenario 006 guide (old 004 merged into it)](../../../cli/docs/scenarios/Scenario%20006%20%E2%80%94%20Manufacturing%20QA%20Reject%20then%20Approve.md) · [Blueprint 3](../../../evidence/blueprints/blueprint-3-the-sensor.md) |
| 09 | **Aroha Te Whare**, Rangatahi Trust | 2 staff + volunteers · Community charity | High-trust governance & local-first | Multi-approver safeguarding policy, local-first model transparency, non-technical volunteer UX | Sensitive youth data stays local; no single-click bypass of safeguarding | [09-aroha-te-whare-rangatahi-trust.md](./09-aroha-te-whare-rangatahi-trust.md) | [current Scenario 010 guide](../../../cli/docs/scenarios/Scenario%20010%20%E2%80%94%20Charity%20Safeguarding%20Intake.md) |
| 10 | **Ben Kowalski**, ClearView SaaS | 8 staff · B2B software | Pure Digital Pipeline + Event-driven (Blueprints 1 & 6) | Scheduled recurring Tasks, Event-driven downstream review, deny rules, model budget panel | Zero unauthorized external/shell/email execution; bounded external spend | [10-ben-kowalski-clearview-saas.md](./10-ben-kowalski-clearview-saas.md) | [current Scenario 004 guide](../../../cli/docs/scenarios/Scenario%20004%20%E2%80%94%20SaaS%20Support%20Triage%20on%20a%20Schedule.md) · [Blueprints 1 & 6](../../../evidence/blueprints/README.md) |
