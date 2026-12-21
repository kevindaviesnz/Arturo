# Scenario 003 — Legal contract review

## Goal and boundary

Harbour Legal is a fake law practice. It wants help with contract reviews.
Arturo will spot issues in business contracts. This is only a first look.
The principal lawyer stays responsible for the advice. The **principal** is
the lawyer in charge.

In Arturo, a business is called an **Enterprise**. One area of work is a
**Function**. A **Worker** does work in a Function. A Worker can be AI or a
person. A **Task** is one clear job.

Do not use real client names here. Do not paste contract text. Do not paste
private legal advice or personal details. Use fake details only.

Arturo has no contract to read here. It has no legal research tool. The AI
draft is not legal advice. It cannot say what a real contract means.

## Set up and staff the Function

Start Arturo first, as the scenario guide README shows. After setup, check
for `Local only (qwen2.5:14b)`. You can also check with `/governance`.

Be careful with `/reset`. It wipes the local Arturo data for good. You cannot
undo it. Skip `/reset` if you want to keep your work. A bare `yes` deletes
nothing.

Type the setup commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Harbour Legal"
                       · "Provide careful, independent and client-centred legal services."
                       · skip
/function            → 1 · "Commercial Contract Review"
                       · "Identify material commercial contract issues and prepare a traceable briefing for principal-lawyer review."
                       · skip
/add-human-worker    → "Principal Lawyer" · 1 (signs off sensitive work) · skip
/function start "Commercial Contract Review"
/staff               → yes to each Worker it proposes
```

Reply `yes` to each Worker Arturo suggests. This is called staffing the
Function. It gives the Function Workers who can do the Tasks.

## Add deterministic governance

“Governance” means the rules and records that control the work. A
**deterministic** rule is a fixed rule. It works the same way each time. It
does not depend on what the AI model thinks.

Add this fixed rule:

```text
/governance policy add "Legal analysis requires principal review" --effect require-approval --capability "analysis"
/governance policy inspect "Legal analysis requires principal review"
```

The rule holds matching work for a person. Legal analysis must wait for the
principal to check it.

Signed approvals use a local signing key. In offline local mode, Arturo makes
that key for you. Networked runs are different. They need a valid external
`APPROVAL_SIGNING_SECRET`. Or they need `APPROVAL_SIGNING_SECRET_FILE`.

## Create, approve, and inspect the analysis

Make the Task. “Synthetic” means fake. This Task uses fake facts only.

Wait before you approve it. First check `/tasks`. The Task must say
**Blocked — awaiting approval**. “Approval” is the go-ahead to run. Arturo
needs a moment to set up the approval record. If you approve too soon, it may
say there is nothing to approve yet.

```text
/task                → 1 · "Using synthetic assumptions only, identify the material commercial issues a principal lawyer should check in a software supply agreement: liability, indemnities, IP ownership, data protection, termination, and service levels. Separate general issue-spotting from claims needing the actual contract text. Do not give legal advice or claim to have read a real agreement." · 1 (nothing to work from)
/approval-status <task-id>
/approve <task-id> --as "<your name>"
/tasks
/task inspect <task-id>
```

Your approval lets the Task run. It does not prove the legal points are
right. Check the result. It should say `Unverified model synthesis`. That
means the AI wrote a draft. No one has checked it yet. Arturo must not learn
from this draft on its own.

## Inspect the operating record

```text
/timeline
/health "Commercial Contract Review"
/memory
```

Check the Function's **Health**. Health shows how the work has gone so far.
It does not show that the advice is right. A new Function may show `Unknown`.
It may show poor Health. That can be correct. It may have no results yet.

## Safe completion condition

You are done when the record shows each step. It shows the staffing. It shows
the rule check. It shows the human decision. It shows the Task run. It shows
the evidence label.

Only an authorised lawyer can give final advice. That lawyer must read the
real contract. They must use sources they can trust.
