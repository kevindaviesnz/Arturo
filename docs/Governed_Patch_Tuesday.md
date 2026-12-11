# Governed Patch Tuesday: Compressing an Overnight Vulnerability Rollout Into Minutes of Human Sign-Off

*How an AI-native control plane turns Patch Tuesday from an all-night manual war room into disciplined, audited, ring-by-ring execution — without ever giving an AI agent root shell access.*

---

## The Problem Every CISO Knows

When Microsoft’s monthly security release drops, good security teams don’t panic — they execute a disciplined playbook:

1. Filter hundreds of advisories down to the **top CVEs with known exploits** (CISA KEV and actively exploited zero-days).
2. Map those CVEs to real hosts, services, and **bespoke business customizations** that could break.
3. Stage and verify **tested changes** in a canary / test ring before touching production.
4. Roll out steadily through the night — while racing attackers (increasingly AI-assisted) who weaponize newly disclosed patches within hours.

The bottleneck isn’t discipline. It’s **human wall-clock time** spent correlating advisories against asset inventories, drafting change records, chasing compatibility checks, and babysitting staged rollouts at 2 a.m.

At the same time, no credible CISO will hand an unconstrained AI agent SSH or domain-admin credentials and hope for the best. One prompt injection hidden in a release note, or one hallucinated compatibility check on a customized line-of-business server, turns an automated patch run into a company-wide outage.

---

## The Arturo Pattern: AI for Triage, Deterministic Code for Execution, Humans for Authority

[Arturo](https://github.com/kevindaviesnz/Arturo) is an open-source (Apache 2.0) operating system for governed AI-native operations. Its core design rule is simple: **AI Workers never self-authorize consequential actions, never run free-form production shells, and never upgrade model output to verified fact.**

Applied to Patch Tuesday, the operating model separates cognitive speed from deterministic execution across **four enduring Business Functions** and **two accountable Human roles** (CISO / Security Lead and Change Manager):

```text
Microsoft MSRC + CISA KEV Feeds (untrusted external input)
        │
        ▼
1. CVE & KEV Intake              [researcher]  — Isolates untrusted advisory text; extracts structured KEV CVEs
        │
        ▼
2. Asset & Customization Impact  [analyst]     — Maps CVEs to CMDB assets & bespoke app dependencies
        │
        ▼
3. Change & Compliance Gate      [guardian]    — Independent AI gatekeeper (VERDICT: PASS / REJECT)
        │
        ▼
   ┌──────────────────────────────────────────────────────────────┐
   │  DETERMINISTIC RING EXECUTION (HMAC-Signed Procedures)       │
   │                                                              │
   │  Ring 0 (Test / Canary) ──► Automated Health Probes          │
   │         │                                                    │
   │         ├─ Health Check FAILS ──► Circuit Breaker TRIPS      │
   │         │                         (Auto-PAUSED · 0 Prod hit) │
   │         │                                                    │
   │         └─ Health Check PASSES ──► Human 60-Second Sign-Off  │
   │                                    (/approve --as "CISO")    │
   │                                           │                  │
   │                                           ▼                  │
   │                              Ring 1 / Prod Rollout via       │
   │                              Intune · WSUS · Ansible · SSM   │
   └──────────────────────────────────────────────────────────────┘
        │
        ▼
4. Fleet Watchdogs               [observer]    — Read-only telemetry & anomaly monitoring across rings
```

---

## Five Security Invariants That Make This CISO-Grade

1. **No AI Root Shell — Ever:**
   AI Workers perform cognitive work (CVE correlation, customization risk analysis, change-ticket drafting, anomaly explanation). Actual patch execution runs only as **parameterized, HMAC-signed Procedures** calling allowlisted enterprise APIs (`deploy_patch_ring(kb_id, ring="test")` via Intune, WSUS/SCCM, Ansible AWX, or AWS SSM) — never LLM-generated shell strings.

2. **Untrusted Input Isolation (Least Privilege):**
   External security advisories, vendor release notes, and inbound emails are untrusted data that can carry prompt injections. Only a dedicated intake Worker holds explicit permission to parse raw external feeds into schema-validated records before downstream analysts or operators ever see them.

3. **One Archetype Per Worker + Independent Gatekeeping:**
   Every AI Worker belongs to strictly one archetype (`researcher`, `analyst`, `guardian`, `operator`, or `observer`). The Worker that prepares a change plan can never approve its own plan — an independent `guardian` vets every change package first, and **AI `VERDICT: PASS` never counts as human sign-off**.

4. **Deterministic Circuit Breakers & Blast-Radius Containment:**
   Per-Function HMAC-signed circuit breakers automatically pause a rollout and open an escalated Human Task if rejections or canary health-probe failures spike. Ring 0 (Test) credentials and Ring 1 (Prod) credentials are scoped separately in the encrypted secret store, so a failed canary **physically cannot promote to production**. Tampering with persisted oversight rules in SQLite fails closed immediately.

5. **Evidence Provenance Always Visible:**
   Every output clearly separates **verified telemetry** (CISA KEV match, MSRC KB ID, canary smoke-test exit code `0`, signed human approval) from **unverified model synthesis** (an AI analyst’s hypothesis about a custom application conflict).

---

## Where the Time Savings Actually Come From

| Patch Tuesday Stage | Traditional Overnight Process | Governed Arturo Control Plane |
| --- | --- | --- |
| **MSRC + CISA KEV Filtering** | Manual review of advisories & severity triage (45–90 min) | Automated intake & KEV prioritization (< 2 min) |
| **Asset & Customization Impact** | Cross-checking CMDB, app owners & known conflicts (1–2 hrs) | Automated mapping + flagged customization risks (< 3 min) |
| **Change Package & Compliance Check** | Manual CAB tickets, rollback plans & peer checks (30–60 min) | AI-drafted change Artefacts + independent `guardian` gate |
| **Ring 0 Canary Testing** | Manual patching + waiting on smoke tests (1–2 hrs) | Deterministic signed Procedure + automated health probes |
| **Human Decision Point** | Babysitting consoles through the night | **~5 minutes of evidence-backed review & signed `/approve`** |
| **Prod Ring Rollout** | Manual wave progression & watching dashboards | Governed ring progression with auto-pause circuit breakers |

---

## Honest Status: What Works in Arturo Today vs. What Is Next

Arturo is pre-release and intentionally transparent about what is enforced in code today versus what is in active development:

### Already Implemented & Verified Today
- **Deterministic governance engine:** Policy rules, HMAC-signed human approvals (`/approve`, `/task signoff`), role-scoped humans (`approval` vs. `task`-only), and fail-closed SQLite tamper detection.
- **Fleet-scale oversight:** Single-archetype AI Workers, independent `guardian` pass-on gates, per-Function HMAC-signed circuit breakers (`3/4/20` auto-pause + blast-radius isolation), and cryptographic 5% random human audit sampling.
- **Least-privilege data boundaries:** Explicit opt-in `email-read` gating and outbound HTTPS adapters (`http.get`, `http.post`, `webhook.send`) with strict host allowlists (`ARTURO_HTTP_ALLOWED_HOSTS`), encrypted secret injection, rate limits, and retries.
- **Signed Procedure-by-reference model:** Versioned, HMAC-verified Procedure resolution (`cli/src/procedures/`) so execution instructions never travel inside untrusted Task payloads.
- **Proven at 120-AI-worker scale:** Runnable 3-human / 120-AI-worker governance proof demonstrating **96% human review load reduction** with zero false breaker trips (`npm run scenario:claims-fleet`).

### Next Milestones for Live Patch Tuesday Execution
1. **Live Read-Only Security Feeds + Persisted Procedures:** Governed HTTPS connectors for live **CISA KEV** and **Microsoft MSRC CSAF/CVRF** feeds, paired with SQLite-persisted deterministic multi-step Procedure execution.
2. **Enterprise Patch Engine Adapters:** Parameterized Procedure connectors for existing patch planes (Microsoft Intune / Graph, Ansible AWX, AWS SSM, ServiceNow).
3. **Telemetry-Driven Circuit Breakers:** Extending Arturo’s existing circuit breakers so deterministic external health probes (exit codes, service health HTTP checks, crash telemetry) automatically trigger pause + rollback before advancing rings.

---

## Try Arturo’s Fleet Governance Locally (No Cloud Keys Required)

From the `cli/` directory of [github.com/kevindaviesnz/Arturo](https://github.com/kevindaviesnz/Arturo):

```bash
npm install
npm run scenario:claims-fleet
npm run try:claims-fleet
```

Everything runs locally in an isolated sandbox (`.data/claims-fleet`) using SQLite and deterministic HMAC verification — proving how a small team of accountable humans can govern 100+ AI workers without approval fatigue or blind trust.
