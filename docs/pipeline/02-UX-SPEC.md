# UX Specification — Arturo v0.6 Depth & Trust Hardening (Days 61–90)

**Date:** 15 December 2026
**Author:** UX Designer (Team Lead Pipeline — Stage 2)
**Input BRD:** `docs/pipeline/01-BRD.md`
**Target Audience:** Solo professionals (lawyers, accountants, consultants) and security-conscious evaluators operating Arturo in a local terminal.
**Status:** Ready for User Approval (Stage 2 Gate)

---

### 1. Pain Point Analysis

Cryptographic upgrades (Ed25519 key enrolment/rotation, hash-chained audit logs, client-scoped memory, DNS-pinned networking, and SQLite backups) easily fail non-technical solo professionals when exposed as raw cryptography jargon (Nielsen's *Match between system and the real world* and *Visibility of system status*). Assuming a solo principal uses Arturo daily between client calls without a dedicated security team, three high-friction failure modes emerge: (1) users cannot tell at a glance whether a past sign-off is backed by their own personal signing key or the shared local key; (2) silent tampering or client-memory leakage erodes trust if audit/memory integrity errors stay hidden in raw logs instead of surfacing plainly; and (3) backup commands that tell users to copy `.db` files directly risk silent SQLite corruption or forgotten signing keys during recovery.

---

### 2. Design Recommendations

1. **Plain-English Personal Key & Provenance Labels (US-1 — `/me`, `/signoff`, `/governance`):**
   - Replace cryptographic jargon with scannable 12-year-old-level labels across `/me` and approval/sign-off records:
     - Active personal key: `Personal key   Active (<short-id>, enrolled <date>) — your approvals are signed with your own key.`
     - No personal key yet: `Personal key   Not set up — approvals use the shared computer key (tamper-checked, not personal-key signed).`
     - Retired historical key: `Signed with personal key <short-id> (retired <date> — still verified).`
     - Revoked key: `[ALERT] Personal key <short-id> was revoked on <date>.`
   - Keep key enrolment and rotation behind simple, guided plain-English prompts (no PEM blobs or hex dumps printed to the default screen).

2. **Action-First Integrity & Scope Badges (US-2 & US-3 — `/governance`, `/memory`):**
   - In `/governance`, add two compact, honest lines that stay quiet when healthy and break out into explicit plain-text `[ALERT]` rows only on failure:
     - Healthy: `Audit log        Verified (<N> chained events)` and `Memory           Signed & client-isolated`
     - Tampered: `[ALERT] Audit log integrity FAILED at event #<seq> — records may have been altered.` / `[ALERT] <N> memory item(s) failed tamper check and are excluded from AI prompts.`
   - In `/memory`, display explicit scope badges (`Client: <name>`, `Work: <name>`, `Business`, or `Global`) so a solo lawyer can confirm in one second that client notes stay inside that client's boundary.

3. **One-Command Safe Backup & Plain-English Recovery Checklist (US-5 — `npm run backup` & `docs/BACKUP_AND_RECOVERY.md`):**
   - Make `npm run backup` output a crisp, 3-line plain-English receipt showing:
     1. Where the safe SQLite snapshot + SHA-256 manifest were saved (`Backup saved   <path>`),
     2. That integrity checks passed (`Integrity      Verified (SQLite snapshot + audit chain OK)`), and
     3. One clear reminder to store the backup folder and any separate `APPROVAL_SIGNING_SECRET_FILE` in a safe encrypted place (never committed to Git).
   - Keep `docs/BACKUP_AND_RECOVERY.md` scannable with numbered 3-step backup and 3-step restore checklists written at ~12-year-old reading level.

---

### 3. Edge Case & Accessibility Concern

**Color-Only Trust & Tamper Signals (WCAG 1.4.1 — Use of Color) and `NO_COLOR=1` / Screen-Reader Clarity:**
Every integrity warning (revoked personal key, broken runtime event hash chain, tampered Operational Memory entry, or blocked loopback/DNS-rebinding refusal) must lead with an explicit plain-text prefix (`[ALERT]`, `[BLOCKED]`, or `Verified`) rather than relying on ANSI green/red terminal colors, and must never emit raw ANSI escape codes into stored entry bodies or logs. Additionally, during key rotation or backup verification on narrow (<80-column) terminals, keep key IDs shortened to 12 characters (`key-<8-hex>`) so lines never wrap mid-label and break column alignment.
