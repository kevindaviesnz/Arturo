# Scenario 010 — Charity safeguarding intake

## Goal and boundary

Harbour Youth Trust is a fake charity. In Arturo, a business is an
**Enterprise**. One named person must answer for each referral choice. That
person is the **principal** for this exercise. Here, the Safeguarding Lead
holds that duty.

Safeguarding means keeping young people safe. Intake means taking in a
concern and sorting next steps. A referral means passing a concern to an
outside service. Every referral is a human decision.

**Use no real names, identities, or allegations.** An allegation is a claim
that someone did wrong. This is a fake process exercise only. “Synthetic”
means fake. “Anonymised” means no one can be identified. Arturo makes no
referral. It reaches no conclusion about any person.

Treat this as a sandbox. A sandbox is a safe practice copy. It is not a real
case system. Do not paste a real concern, even with names removed.

“Governed” means Arturo keeps clear records. Rules can hold work for a
person. Arturo records who let work run. It records who made each choice.

Start Arturo first. Follow “Before running a scenario” in the scenario
README. Check that Arturo says `Local only (qwen2.5:14b)`. If it names
`llama3.2:latest`, stop and fix the start command.

Every command below is typed on its own. Arturo asks for what it needs.
There are no switches to copy. A switch is an extra setting after a command.

## Set up the charity and the Function

A **Function** is one area of work. Here, it is Safeguarding Intake. A
**Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

First, reset only if you mean to. Be careful. `/reset` wipes local Arturo
data for good. You cannot undo it. Skip it if you want to keep your work.

Type:

```text
/reset
```

Confirm exactly as prompted. Type each business name exactly. Or type
`wipe everything` when there is no business. A bare `yes` deletes nothing.
Arturo first offers a copy of signed records. Type `no copy` to skip it.

Next, make the Enterprise. Type:

```text
/enterprise
```

Choose `1`, then answer:

- Name: `Harbour Youth Trust`
- What it does: `Keep young people safe with careful process and accountable human decisions on every concern.`
- Anything more: `A registered charity supporting at-risk young people. It never records real identities in Arturo.`

“At-risk” means more likely to be harmed. Check the name before you go on.
It should say Harbour Youth Trust.

Next, make the Function. Type:

```text
/function
```

Choose `1`, then answer:

- Name: `Safeguarding Intake`
- What it keeps doing: `Frame safeguarding concerns into evidence needs and route referral decisions to an accountable lead.`
- Anything more: `Process framing only. Every referral decision belongs to a trained lead.`

“Frame” means set out questions and proof needs. It does not mean decide
what happened. Check the Function name before you go on.

## Add the accountable lead

Now add the person in charge. Type:

```text
/add-human-worker
```

- Name: `Safeguarding Lead`
- Role: choose `1` — signs off sensitive work
- Email: `lead@example.com`, or `skip`

The role matters here. Only an approval-capable person can sign off this
work. “Approval-capable” means allowed to give that approval. Sign-off comes
after work is finished. A named person reads it and accepts it.

Someone with no sign-off role cannot do that. You would only find out later,
at `/approve`. So choose role `1` now. Check the name and role before you go
on.

## Staff the Function

Now staff the Function. Type:

```text
/staff
```

Accept the AI Workers Arturo proposes. Say `yes` to each one. **The plan is
model-generated, so the names and how many are proposed differ every run.**
Do not script them. “Script” here means write them down in advance.

Registering a Worker is not the same as putting it to work. “Registering”
means adding the Worker to Arturo. `/staff` attaches Workers to the
Function. That is what lets them do its Tasks.

`/staff` also records approval coverage. You accepted that coverage just
now. Arturo saves it as a Governance rule. Governance means the rules and
records that control work. That rule covers work that reaches outside
Arturo. That limit matters in a moment.

## Add governance and a strict house rule

Now add your own rule. Type:

```text
/governance
```

Choose `1`, then answer:

- What the rule is for: `Safeguarding analysis requires lead sign-off`
- What should happen: `1` — wait for a person to say yes
- Which work it covers: pick **analysis**, from the group headed "Arturo can spot these in a task you type"
- Risk level: `1` — every task of that kind

A capability is a kind of work. `analysis` is one capability. Arturo can
spot it in a Task you type. The list is split for a reason. A rule keyed on
a capability Arturo cannot recognise will not match a typed Task. “Keyed on”
means tied to. That rule can still apply another way. It applies to work
that declares the capability itself.

The rule's name uses the words “sign-off”. But the step it forces is a
go-ahead. A person must say yes before the Task runs. That yes does not
accept finished words. Sign-off is a later, separate step.

Next, save a strict house rule. Arturo calls a saved note **Memory**. A
person typed the note. That does not make it proof. It is a rule to follow,
not a fact. Type:

```text
/memory
```

Choose `1`, then:

- The note: `Never name a real child or worker; frame concerns as process only; every referral decision is a human decision.`
- Where it applies: choose `Safeguarding Intake` — only this Function's work

Check the scope before you save. “Scope” means where the note applies. It
should apply to Safeguarding Intake only.

## Reject an over-specific draft

Now make a Task that goes too far. It mixes process with a specific case.
You will reject it before it runs. Type:

```text
/task
```

Choose `1`, then describe the work:

> Analyse, using a fully synthetic and anonymised example only, how a reported safeguarding concern should be handled as a process: what to record, the immediate questions to ask, who must be informed, and thresholds for external referral. Do not name anyone or allege wrongdoing.

Choose `1` when asked what it should work from. It has everything it needs.

Arturo may note **partial coverage**. That means cover is not complete. The
staffed Worker it chose does not itself hold `analysis`. An archetype is the
Worker's type or pattern. Some archetypes cover `analysis`. This one may
not.

That is the honest state of a team-staffed Function. It is not an error. Add
a Worker whose archetype covers it if the work depends on it.

Now check the Task state. Type:

```text
/tasks
```

Wait until the Task reads **Blocked — awaiting approval**. Arturo needs a
moment to set up the approval record. If you check too soon, it will
correctly show nothing. Do not approve or reject it yet.

Then check why it is waiting. Use the Task ID Arturo shows. Do not guess an
ID. Type:

```text
/approval-status <task-id>
```

Read the `Waiting because` line. It names the rule that is holding the work:

```text
Waiting because  Safeguarding analysis requires lead sign-off (policy-...)
```

**The rule you wrote is what is holding this. It holds only because you
wrote it.** The rule `/staff` created covers the same Function. But it
covers only work that reaches outside Arturo. That means sending an email.
It means running a command. It means writing a file.

Analysis produces text. So that rule does not match. Without your rule, this
Task would have run unattended. “Unattended” means with no person checking
first.

That is the point to teach. Do not assume work waits for your rule. Read
which rule Arturo names. Change your rule to a capability this Task does not
request. Then the Task stops waiting altogether. That is the honest test. A
rule protects only what it matches.

Now reject the Task. Say why. Type:

```text
/reject <task-id> "Concern description mixes process with a specific allegation; reframe as process only before analysis." --as "<your name>"
```

The reason becomes part of the approval history. That history is durable.
“Durable” means it stays on the record. Rejection does not rewrite the
instruction. A corrected version must be submitted explicitly. “Explicitly”
means you must send it as a new, clear step.

## Approve a process-only revision

Now make a better Task. This one asks about process only. It names no one.
It alleges no wrongdoing. Type:

```text
/task
```

Choose `1`, then:

> Revised analysis, fully synthetic and anonymised: analyse only the process steps, the questions to ask, information-sharing thresholds, and the point at which a trained human must decide on referral. No allegations, no identities.

Choose `1` again for what it works from. Wait for `/tasks` to show it
awaiting approval. Then give the go-ahead. Use the Task ID Arturo shows:

```text
/approve <task-id> --as "<your name>"
```

Your approval lets the Task **run**. It does not approve the words Arturo
writes. It is not sign-off. It does not make a referral.

Wait for execution. “Execution” means the Task running. Then read the full
result:

```text
/task inspect <task-id>
```

The result is labelled **unverified model synthesis**. In plain words, the
AI made it and no one has checked it yet. It describes a process. It is not
advice about any person. It is not a referral.

Check it with care. It should name process steps only. It should name
questions to ask. It should name information-sharing thresholds. A threshold
is the point where a step must happen. It should name where a trained human
must decide. It must not name anyone. It must not allege wrongdoing.

## Record the referral decision as human work

Now record the referral choice. A **Human Task** is a job for a person, not
for AI. Type:

```text
/create-human-task
```

- Title: `Referral decision`
- What they must do: `Decide whether the synthetic concern would meet the threshold for external referral, and what evidence and support must accompany it. Do not make a real referral.`
- Why a person: `Only a trained lead can make a referral decision.`
- Who: choose `Safeguarding Lead`

Then list the Human Tasks and complete this one. Type:

```text
/human-tasks
/complete-human-task
```

Pick the task, then record what was decided:

> On these synthetic facts the threshold is met; a trained lead would refer with a written chronology and ensure immediate safety and support. Planning only.

A chronology is a list of events in time order. “Planning only” means no
real referral happens. Completion is attributed to `Safeguarding Lead`
without asking. “Attributed” means recorded under that name. An assigned
task can only be completed by its owner.

Check the record at the end. Type:

```text
/human-tasks
/timeline
```

`/human-tasks` should show the completed choice. `/timeline` should show the
steps in order. Look for the rejection and its reason. Look for the
go-ahead. Look for the lead's recorded choice.


## Fair process (from old Scenario 037)

- Reject and reframe work that would decide a person’s entitlement from thin evidence.
- Name appeal rights, evidence standards and who can review the decision.

## Safe completion condition

You have finished safely when:

- the process was framed with no one identified;
- an over-specific draft was rejected with a recorded reason;
- an AI Worker produced a process-only analysis;
- a person gave the go-ahead before it ran; and
- a trained lead recorded the referral decision as human work.

No real concern was handled here. Arturo made no referral. It reached no
conclusion about any person. A trained safeguarding professional remains
responsible for any real decision. That person must follow the applicable
framework. “Applicable” means the rules that apply to that case.
