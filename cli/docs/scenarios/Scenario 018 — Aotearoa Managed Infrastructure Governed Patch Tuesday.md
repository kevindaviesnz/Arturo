# Scenario 018 — Governed Patch Tuesday (signed Procedures)

> **Procedures proof — audience decision pending.** This is a signed-Procedures lesson, not a fleet-size lesson. This scenario addresses a fleet operator, not Arturo's first solo-professional user. It is a script-seeded governance proof with synthetic data, not a customer deployment, benchmark of model quality, or evidence that any external system was touched. Evidence status: the commands and scripts named here are in the repository; this page was reconciled against them in December 2026, but no dated capture transcript is published for this scenario, so treat the outcomes below as what to verify when you run it, not as recorded results.

In plain words: a **fleet** is many AI Workers at once. This guide is for a
fleet operator. That audience choice is still pending. Do not treat this as
settled, and the data is synthetic. “Synthetic” means fake. A script seeds the
setup. “Seeds” means it creates the starting records, and this is not a customer
deployment. It is not proof of model quality. It is not evidence any outside
system was touched. No dated capture transcript is published, and so check each
outcome when you run it. Do not cite outcomes as recorded results.

## Business problem

Microsoft releases Patch Tuesday advisories each month. An advisory is a notice
about security fixes. **Aotearoa Managed Infrastructure** must act fast, and it
must close actively exploited CVEs. A CVE is a named security flaw. CISA KEV is
a list of exploited flaws. It must not risk a production outage, and an outage
means real systems stop working. Some servers run bespoke customisations.
“Bespoke” means made for one customer. Those are line-of-business
customisations, and they support that customer's core work.

In Arturo, a business is an **Enterprise**. A **Function** is one area of work.
A **Worker** does work in a Function. A **Task** is one clear job, and a **Human
Task** is a job for a person. An **Artefact** is a file Arturo records and
checks. “Governed” means Arturo keeps approval and check records. A go-ahead
lets a Task run, and Sign-off is different. Sign-off means a named person
accepts finished work.

Three people hold different roles:

- **Kahu Wiremu** (`approval`, CISO / Owner).
- Kahu publishes HMAC-signed deterministic Procedures.
- A Procedure is a fixed set of steps.
- “Deterministic” means fixed rules, not AI judgement.
- HMAC is a code that proves records were not changed.
- Kahu signs off Production ring promotion.
- A ring is a staged group of hosts.
- “Promotion” means moving a fix to a wider ring.
- Kahu resets tripped circuit breakers.
- **Meera Patel** (`approval`, Change Manager).
- Meera reviews bespoke-customisation change risks.
- Meera reviews escalated Ring 0 canary failures.
- A canary is a small first test group.
- “Escalated” means passed up to a person.
- **Liam Brooks** (`task`, Ops Engineer).
- Liam executes assigned remediation Human Tasks only.
- “Remediation” means fixing the flaw.
- Liam cannot publish Procedures.
- Liam cannot sign off production releases.
- Liam cannot reset circuit breakers.

Arturo separates three things. It separates **cognitive triage** from
**deterministic execution**. “Cognitive triage” means AI sorting and judging,
and “Execution” means carrying out fixed steps. It also separates both from
**human authority**. Authority means who may decide.

1. Persisted Procedures are HMAC-signed and deterministic. “Persisted”
   means saved in the database. They are `proc-kev-msrc-intake@1`,
   `proc-kev-msrc-intake@2`, `proc-live-kev-fetch@2`,
   `proc-ring0-canary-check@1`, `proc-awx-ring-deploy@1`,
   `proc-intune-ring-deploy@1`, and `proc-ring0-rollback@1`. They run only
   through allowlisted HTTPS. “Allowlisted” means only named hosts are
   allowed. They use typed deterministic handlers. A handler is code for
   one step type. Execution steps make zero LLM calls. An LLM is the AI
   model. They run zero raw OS shell commands. That means no direct
   operating-system commands.
2. Live `--live` mode fetches two feeds. It fetches the CISA KEV catalog.
   It fetches the latest monthly Microsoft MSRC release. That release is a
   CVRF JSON document. JSON is a structured data format. It extracts real
   Microsoft KB numbers. A KB number names a Microsoft update. It strips
   ANSI escape sequences first. Those are terminal control codes. It also
   strips control characters. Then it saves verified `evidence` Artefacts.
3. Two adapters are parameterized. “Parameterized” means settings are
   passed in. They are Microsoft Intune (Graph API) and Ansible AWX. An
   adapter connects Arturo to another tool. They enforce separate encrypted
   per-ring secrets. “Encrypted” means scrambled so others cannot read
   them. The rings are `ring-0-canary` and `ring-2-prod`. They refuse
   `ring-2-prod` deployment without sign-off. That sign-off must be a
   verified human `/task signoff`.
4. A Ring 0 canary failure can trip the breaker. The failure is a bespoke
   customisation failure. The breaker is `1/1/10`. Machine telemetry trips
   it directly. Telemetry means measurements from machines. The function is
   `evaluateFunctionOversightAfterTelemetry`. Arturo runs an automatic
   Ring 0 Intune rollback. “Rollback” means undoing the change. It pauses
   `Ring Rollout & Watchdogs`. It touches **0 Prod hosts**.

## Automated governance proof and isolated sandbox

A **sandbox** is a separate test area. It keeps test data apart, and run the
offline proof from `cli/`. “Offline” means it uses no live feeds. It tests
KEV/MSRC filtering. It tests CMDB correlation, and a CMDB lists systems and
their links. It tests bespoke-customisation correlation too. “Correlation” means
matching records together. It tests clean canary signed promotion, and it tests
the broken-customisation Ring 0 pause. That pause comes from the circuit
breaker. It tests `Liam Brooks` role refusals. It tests the allowlist
fail-closed check, and “Fail closed” means it stops, to stay safe. It tests
SQLite Procedure HMAC tamper detection. SQLite is the local database file.
“Tamper” means changing records by hand.

```bash
npm run scenario:patch-tuesday
```

Live mode is read-only HTTPS intake, and “Intake” means bringing data in. It
reads official CISA KEV and Microsoft MSRC feeds. `ARTURO_HTTP_ALLOWED_HOSTS`
strictly gates it. That setting names the allowed hosts. Type:

```bash
ARTURO_HTTP_ALLOWED_HOSTS=www.cisa.gov,api.msrc.microsoft.com npm run scenario:patch-tuesday -- --live
```

Warning: live mode reads real public feeds, and only use it when you mean to. It
still patches no real host.

To open the seeded sandbox in Arturo, type:

```bash
npm run try:patch-tuesday
```

That never touches your default database. Or open the saved sandbox from the
proof run:

```bash
ARTURO_DATA_DIRECTORY=.data/patch-tuesday npm run ui
```

## Live terminal inspection and verification

Inside the seeded session, inspect the records. Inspect the persisted
Procedures, and inspect the governance posture. “Posture” means the current
state of the rules. Inspect the Artefacts. Inspect the escalated Ring 0 canary
Human Task, and type these commands:

```text
/overview
/governance
/procedure
/procedure inspect proc-kev-msrc-intake@1
/procedure inspect proc-ring0-canary-check@1
/artefacts
/human-tasks
```

Now verify the role boundary live. Type this command:

```text
/function update "Ring Rollout & Watchdogs" --reset-circuit-breaker --as "Liam Brooks" --enterprise "Aotearoa Managed Infrastructure"
```

That command should refuse. `Liam Brooks` is in `task` mode. Next, investigate
the Ring 0 failure. It is a bespoke ERP connector failure, and ERP means core
business software. Use `/human-tasks` to find it. Then reset and resume the
Function. An authorised reviewer must do it:

```text
/function update "Ring Rollout & Watchdogs" --reset-circuit-breaker --as "Kahu Wiremu" --enterprise "Aotearoa Managed Infrastructure"
/overview
/governance
```

Check `/overview` and `/governance` after the reset.

## Safe completion condition

Check each point:

- `/procedure` lists all seven Procedures named above.
- Each one shows as `VERIFIED`.
- `/procedure inspect proc-kev-msrc-intake@1` prints its capabilities.
- A capability is a kind of work Arturo tracks.
- It prints numbered deterministic steps too.
- `/overview` lifts the tripped breaker up.
- The breaker is for `Ring Rollout & Watchdogs`.
- It appears in `Next move`.
- `0` Prod hosts were touched.
- That is on the failing bespoke canary.
- `Liam Brooks` is refused on `/task signoff`.
- Liam is refused on Procedure publishing.
- Liam is refused on `--reset-circuit-breaker`.
- AI `VERDICT: PASS` is never human sign-off.
- Unlisted HTTPS hosts fail closed immediately.
- SQLite-tampered Procedures fail closed immediately.
- Zero steps execute in either case.

## What this scenario does not claim

- The offline proof uses synthetic data.
- That covers CMDB and advisory data.
- It does not patch any real host.
- Live mode reads named public feeds only.
- It reads them only when explicitly enabled.
- It reads them only when allowlisted.
- Reading a feed proves little about safety.
- It is not evidence an adapter is safe.
- It does not prove production safety.
- Intune/AWX behaviour here is limited.
- It is governed refusal inside Arturo.
- It is governed sequencing inside Arturo.
- “Sequencing” means ordering the steps.
- It is not a vendor certification.
- It is not a production change record.
