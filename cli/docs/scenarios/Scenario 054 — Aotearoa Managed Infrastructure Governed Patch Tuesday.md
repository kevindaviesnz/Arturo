# Scenario 054 — Aotearoa Managed Infrastructure Governed Patch Tuesday

> **Fleet proof — audience decision pending.** This scenario addresses a fleet operator, not Arturo's first solo-professional user. It is a script-seeded governance proof with synthetic data, not a customer deployment, benchmark of model quality, or evidence that any external system was touched. Evidence status: the commands and scripts named here are in the repository; this page was reconciled against them in December 2026, but no dated capture transcript is published for this scenario, so treat the outcomes below as what to verify when you run it, not as recorded results.

## Business problem

When Microsoft’s monthly Patch Tuesday advisories land, **Aotearoa Managed Infrastructure** must close actively exploited CVEs (CISA KEV) rapidly without risking a production outage on servers running bespoke line-of-business customisations:

- **Kahu Wiremu** (`approval`, CISO / Owner) — publishes HMAC-signed deterministic Procedures, signs off Production ring promotion, and resets tripped circuit breakers.
- **Meera Patel** (`approval`, Change Manager) — reviews bespoke-customisation change risks and escalated Ring 0 canary failures.
- **Liam Brooks** (`task`, Ops Engineer) — executes assigned remediation Human Tasks only; cannot publish Procedures, sign off production releases, or reset circuit breakers.

Arturo separates **cognitive triage** from **deterministic execution** and **human authority**:
1. Persisted, HMAC-signed deterministic Procedures (`proc-kev-msrc-intake@1`, `proc-kev-msrc-intake@2`, `proc-live-kev-fetch@2`, `proc-ring0-canary-check@1`, `proc-awx-ring-deploy@1`, `proc-intune-ring-deploy@1`, `proc-ring0-rollback@1`) execute strictly through allowlisted HTTPS and typed deterministic handlers — zero LLM calls during execution steps and zero raw OS shell commands.
2. Live `--live` mode fetches both the CISA KEV catalog and the latest monthly Microsoft MSRC CVRF JSON release document, extracting real Microsoft KB numbers and stripping ANSI escape sequences and control characters before saving verified `evidence` Artefacts.
3. Parameterized Microsoft Intune (Graph API) and Ansible AWX adapters enforce separate encrypted per-ring secrets (`ring-0-canary` vs. `ring-2-prod`) and refuse `ring-2-prod` deployment without a verified human `/task signoff`.
4. A Ring 0 bespoke-customisation canary failure trips the `1/1/10` circuit breaker directly from machine telemetry (`evaluateFunctionOversightAfterTelemetry`), executes an automatic Ring 0 Intune rollback, and pauses `Ring Rollout & Watchdogs` with **0 Prod hosts touched**.

## Automated governance proof and isolated sandbox

Run the deterministic offline Patch Tuesday proof (KEV/MSRC filtering, CMDB & bespoke-customisation correlation, clean canary signed promotion, broken-customisation Ring 0 circuit-breaker pause, `Liam Brooks` role refusals, allowlist fail-closed check, and SQLite Procedure HMAC tamper detection) from `cli/`:

```bash
npm run scenario:patch-tuesday
```

To test live read-only HTTPS intake against official CISA KEV and Microsoft MSRC feeds (strictly gated by `ARTURO_HTTP_ALLOWED_HOSTS`):

```bash
ARTURO_HTTP_ALLOWED_HOSTS=www.cisa.gov,api.msrc.microsoft.com npm run scenario:patch-tuesday -- --live
```

To open the seeded Patch Tuesday sandbox directly in Arturo’s native terminal (never touching your default database):

```bash
npm run try:patch-tuesday
```

Or open the sandbox saved by `npm run scenario:patch-tuesday`:

```bash
ARTURO_DATA_DIRECTORY=.data/patch-tuesday npm run ui
```

## Live terminal inspection and verification

Inside the seeded `Aotearoa Managed Infrastructure` terminal session, inspect the persisted Procedures, governance posture, Artefacts, and escalated Ring 0 canary Human Task:

```text
/overview
/governance
/procedure
/procedure inspect proc-kev-msrc-intake@1
/procedure inspect proc-ring0-canary-check@1
/artefacts
/human-tasks
```

Verify role-boundary enforcement live:

```text
/function update "Ring Rollout & Watchdogs" --reset-circuit-breaker --as "Liam Brooks" --enterprise "Aotearoa Managed Infrastructure"
```

That command refuses because `Liam Brooks` is registered in `task` mode. After investigating the Ring 0 bespoke ERP connector failure in `/human-tasks`, reset and resume the Function as an authorised reviewer:

```text
/function update "Ring Rollout & Watchdogs" --reset-circuit-breaker --as "Kahu Wiremu" --enterprise "Aotearoa Managed Infrastructure"
/overview
/governance
```

## Safe completion condition

- `/procedure` lists all seven persisted deterministic Procedures named above as `VERIFIED`, and `/procedure inspect proc-kev-msrc-intake@1` prints exact capabilities and numbered deterministic steps.
- `/overview` elevates the tripped `Ring Rollout & Watchdogs` circuit breaker to `Next move` (`0` Prod hosts touched on the failing bespoke-customisation canary).
- `Liam Brooks` is refused on `/task signoff`, Procedure publishing, and `--reset-circuit-breaker`; AI `VERDICT: PASS` is never upgraded to human sign-off.
- Unlisted HTTPS hosts and SQLite-tampered Procedures both fail closed immediately with zero steps executed.

## What this scenario does not claim

- The offline proof uses synthetic CMDB and advisory data; it does not patch any real host.
- Live mode reads the named public feeds only when explicitly enabled and allowlisted; reading a feed is not evidence a deployment adapter is safe in production.
- Intune/AWX adapter behaviour shown here is governed refusal and sequencing inside Arturo, not a vendor certification or a production change record.
