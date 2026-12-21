# Scenario 005 — HR policy drafting with a scoped house style

## Goal and boundary

Meridian People Co is a fake business. In Arturo, a business is called an
**Enterprise**, and it wants HR policy outlines in plain words. HR means human
resources: the people team, and an outline is a short plan, not the full policy.
A qualified person must always sign off the final policy. “Sign off” means a
named person reads the finished work and accepts it.

AI output here is not legal advice. Do not treat it as law. Do not use real
staff details. Do not paste real cases or contracts.

This scenario shows **Memory** at work, and Memory is a note Arturo keeps for
later work. Here, the note holds the house style. House style means the rules
for how this business writes, and the note is scoped. “Scoped” means it applies
to one Function only. It shapes how Arturo works. It does not decide the answer
in advance.

## Set up and staff the Function

Start Arturo first, as the scenario README shows. Check that it says `Local only
(qwen2.5:14b)`.

A **Function** is one area of work. Here, it is Policy Drafting, and a
**Worker** does work in a Function. A Worker can be AI or a person. A **Task**
is one clear job.

Each scenario may start with `/reset`. This wipes your local Arturo data for
good, and you cannot undo it. Skip `/reset` if you want to keep your work. A
bare `yes` deletes nothing.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Meridian People Co"
                       · "Write clear, fair HR policies that a qualified person always signs off."
                       · skip
/function            → 1 · "Policy Drafting"
                       · "Draft plain-language HR policy outlines for human review, never presented as legal advice."
                       · skip
/add-human-worker    → "HR Director" · 1 (signs off sensitive work) · skip
/function start "Policy Drafting"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the Function,
and it gives the Function Workers who can do the Tasks.

## Record the house style as scoped Memory

Now save the house style. Scope it to Policy Drafting. Then list Memory to check
it:

```text
/memory add "House style: plain language, no legal advice, always list where jurisdiction-specific legal review is required." --scope "Policy Drafting"
/memory
```

A person typed this note, and Arturo may use it as context. But it is still an
assertion, and an assertion is a claim someone made. It is not proof. It applies
to this Function only. It shapes the method. It must not force the conclusion.

Check `/memory`. It should show the note, and it should show its scope. It
should show where the note came from. That record of origin is called
provenance.

## Draft, approve, and read the outline

Now draft a remote-work policy outline. Approve the Task to run. Then read the
draft:

```text
/task                → 1 · "Draft a plain-language outline of a remote-work policy: scope, eligibility, expectations, equipment, security, and the points that need jurisdiction-specific legal review. Do not give legal advice or cite specific statutes as settled." · 1 (nothing to work from)
/approve <task-id> --as "<your name>"
/task inspect <task-id>
/timeline
```

Wait first. Run `/tasks` until the Task says **Blocked — awaiting approval**.
Only then approve it. Arturo needs a moment to set up the approval record. If
you act too soon, it may say there is nothing to approve yet.

Your approval is a go-ahead, and it lets the Task **run**. It is not a sign-off.
The HR Director signs off sensitive work. Sign-off comes later, on finished
words a person has read.

Copy the Task ID from Arturo's output. Use it in place of `<task-id>`. Read the
full result with `/task inspect <task-id>`.

## What to verify

Check each point:

- The outline uses plain words.
- It flags points that need legal review.
- Legal review depends on place. Law differs by country and state. That
  place is called the jurisdiction.
- The result is labelled `Unverified model synthesis`. That means the AI
  made a draft. No one has checked it yet.
- Memory stays scoped to `Policy Drafting`.
- Memory shows where it came from.
- The outline does not give legal advice.
- It does not state laws as settled fact.


## Memory boundaries (from old Scenarios 003, 007 and 031)

- Memory is an assertion, not proof. Scope it to the Function that needs it.
- Separate observed facts from projections. An Event may create no Task; that can be the correct result.
- Health `Unknown` means no outcome evidence yet, not safe or unsafe. Keep secrets out of Memory.

## Safe completion condition

You have finished safely when Arturo gives a review-ready outline. The
legal-review points are flagged in plain sight.

A qualified HR or legal professional stays responsible, and they own the final
policy. The draft alone is not a policy.
