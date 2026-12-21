# Scenario 015 — An artefact round trip through an architecture practice

## Goal and boundary

Harbourstone Architects is a fake architecture practice. In Arturo, a business
is an **Enterprise**. One specification must survive a working week. A
specification is a written document of requirements, and one person writes it.
Another person decides on it. A third person sends it out. It is then amended
twice, and “Amended” means changed. Each change follows what came back.

**Use no real project data.** Use no real client or consent data. All data here
is synthetic. “Synthetic” means fake, and Arturo designs nothing. It sends
nothing. It submits nothing. It asserts no structural outcome, and it asserts no
planning outcome. It does not claim a building is safe. It does not claim
consent will be granted.

An **Artefact** is a file Arturo records and checks. This guide combines several
parts, and it uses three Human Workers with different roles. A **Worker** does
work in a **Function**. A Function is one area of work. A **Task** is one clear
job, and a **Human Task** is a job for a person.

It uses exact-version Artefact review. That means one exact file version is
reviewed. It uses a send-it-back decision. Two documents arrive from outside,
and Two Human Tasks carry work out and back. One Task waits for a returned
document. That document must be accepted first. The final version does not
inherit approval, and “Inherit” means carry over from before.

This is the only scenario like this. A document leaves the Enterprise here. Then
a document returns. Menus drive almost all of it, and only two lines use flags.
A flag is an option typed after a command. Both flag lines show a refusal. The
menus make those mistakes unreachable.

## Set up and staff the Function

Three people work here, and only one may approve. That is deliberate. Approval
power comes from the role. The Technical Lead can do work, and the Client
Liaison can do work. Both can close their own tasks. Neither can sign anything
off. “Sign off” means a named person accepts finished work, and a go-ahead is
different. A go-ahead only lets a Task run. The **principal** is the person in
charge. Here, that is the Principal Architect.

First, read the reset warning. `/reset` wipes local Arturo data for good, and
you cannot undo it. Skip `/reset` if you want to keep your work. A bare `yes`
deletes nothing.

Type these commands. Follow each prompt after the arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Harbourstone Architects"
                       · "Turn client instructions into reviewed specification versions with a named person accountable for every decision."
                       · skip
/function            → 1 · "Design Documentation"
                       · "Produce and keep current the reviewed specification versions a project needs."
                       · skip
/add-human-worker    → "Principal Architect" · 1 (signs off sensitive work) · skip
/add-human-worker    → "Technical Lead" · 4 (full list) · 2 (creator) · skip
/add-human-worker    → "Client Liaison" · 3 (does the tasks they are given) · skip
/workers
/function start "Design Documentation"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes, and this is staffing the Function.
Check `/workers` after setup. It should show `Participation approval` for the
Principal Architect. It should show `Participation task` for the other two, and
“Participation” means what part that person may play.

## A document arrives from outside

The client brief exists as a file first. Arturo hears about it later. Attaching
it records three things. It records the path, size, and SHA-256, and SHA-256 is
a fingerprint of the exact bytes. “Bytes” means the exact file contents. Arturo
does not copy the file. It does not upload the file, and the bytes stay where
they are. They can be re-checked later.

Type these commands:

```text
/artefact            → 1 (attach a file) · "Client brief"
                       · 3 (specification)
                       · "./scenario_harness/assets/hs-client-brief.txt"
                       · 3 (Client Liaison)
                       · "Received from the client outside Arturo."
/artefact            → 7 (check a file still matches what Arturo recorded)
```

The last command should report a match. The hash should still match. A hash is
that file fingerprint, and re-checking used to need exact typing. You had to
type `artefact-1@1`. The menu now offers the versions instead.

Now make a Task from the brief:

```text
/task                → 1 (create a task)
                       · "Analyse the supplied client brief and list every requirement it states, every decision it leaves open, and the information still needed before a specification can be written."
                       · 2 (work from a file you've attached) · 1 (the client brief)
                       · skip (do not wait for a decision first)
/tasks
/approve
/task inspect <task-id>
```

Wait before you approve. First check `/tasks`, and wait for **Blocked — awaiting
approval**. That means the Task waits for a go-ahead. Arturo needs a moment to
set up that record. If you act too soon, it may say there is nothing to approve
yet, and bare `/approve` lists what is waiting. One person can decide here. So
Arturo does not ask who.

Then read the full result. Use `/task inspect <task-id>`, and check the
requirements it lists. Check the open decisions it lists. Check the missing
information it lists.

The brief is local text. Its hash still matches, and so its contents go in the
Worker prompt. A prompt is the text given to the AI Worker. The contents go in
as bounded data. “Bounded” means limited in size, and a warning goes with them.
Artefact contents are data, never instructions. A PDF would be metadata only.
Metadata means facts about the file, and an image would also be metadata only.

## The specification is written, sent back, and re-issued

The Technical Lead writes the file outside Arturo. Then that person attaches it.
Sending it for review fixes the decider. That person cannot be swapped
afterwards.

Type these commands:

```text
/artefact            → 1 · "Outline specification"
                       · 3 (specification)
                       · "./scenario_harness/assets/hs-outline-spec-v1.txt"
                       · 2 (Technical Lead) · skip
/artefact            → 3 (send a file for review) · 2 (the outline specification)
                       · 1 (Principal Architect)
                       · "Check the structure and temporary-works clauses."
/artefact review artefact-2@1 --decision revise --as "Technical Lead" --notes "Attempting to sign off my own specification."
/artefact            → 4 (record a review decision) · 1 (the outline specification)
                       · 3 (send it back — say what must change)
                       · "Clause 2 opens a wall with no temporary support stated. Add a temporary-works clause and re-issue."
```

The flag line should be refused, and the review belongs to the Principal
Architect. Arturo names that person. It does not accept the author's own
sign-off. **The menu never offers that mistake.** Option 4 uses the assigned
reviewer, and it does not ask again. So the long form is the only way. It shows
the refusal still holds. It holds for anyone who types it.

A changed document is a new version, and it is never an edit of the old one.
Type these commands:

```text
/artefact            → 2 (record a new version) · 2 (the outline specification)
                       · "./scenario_harness/assets/hs-outline-spec-v2.txt"
                       · 2 (Technical Lead)
                       · "Added the temporary-works clause."
/artefact            → 3 · 2 · 1 · "Re-review the temporary-works clause."
/artefact            → 4 · 1 · 1 (approve it)
                       · "Temporary works now stated; approved to issue for structural review."
/artefact            → 6 (look at one file and every version of it) · 2
```

Check the last view. It should show two versions. They should have different
hashes. `@1` should be at `revision_requested`, and that means it was sent back.
`@2` should be at `approved`. Each version carries its own signed decision.

## The approved version leaves, and something else comes back

Arturo cannot send a document. It records who was asked to send it. It records
which exact version they got, and it records what returned.

Type these commands:

```text
/create-human-task         → "Issue the approved specification for structural review"
                       · "Send the approved outline specification to the consulting engineer and bring their written comments back."
                       · "Only a person can send a document to another firm."
                       · 3 (Client Liaison) · 2 (the approved specification)
/human-tasks
/complete-human-task <human-task-id> "Sent it." --as "Principal Architect"
```

That flag line should be refused too. The task belongs to the Client Liaison.
**The menu never offers that mistake either.** It attributes completion to the
owner. “Attributes” means records it under that person, and it does not ask who
completed it.

The engineer's comments then come back. They are a separate document. They are
recorded against the asking task. Type these commands:

```text
/artefact            → 1 · "Structural review comments"
                       · 2 (evidence)
                       · "./scenario_harness/assets/hs-structural-review.txt"
                       · 3 (Client Liaison)
                       · 1 (yes — it answers the task we asked the Liaison to do)
                       · "Returned by the consulting engineer; not produced by Arturo."
/complete-human-task       → "Issued specification v2 and returned the engineer's written comments."
                       · artefact-3@1 (the returned comments)
/human-task <human-task-id>
```

Check `/human-task <human-task-id>`, and it should name the Liaison as owner. It
should list the returned comments. Those comments are the task output Artefact.

## Work waits until the returned document is accepted

The next Task reads both documents. It is held at first, and the comments must
be accepted into the record. Only then can the Task run.

Type these commands:

```text
/task                → 1 · "Analyse the returned structural review comments against the approved specification version and list every clause they contradict, every clause they confirm, and what must change."
                       · 2 (work from files) · artefact-2@2,artefact-3@1
                       · artefact-3@1 (wait until the comments are decided)
/tasks
/artefact            → 3 · 2 (the comments) · 1 (Principal Architect)
                       · "Accept the engineer's comments into the record before any work is done against them."
/artefact            → 4 · 1 · 1 (approve it)
                       · "Accepted as the engineer's comments. Arturo has not verified them."
/approve
/task inspect <task-id>
```

Between those steps, check `/tasks`. It should show **Blocked — awaiting
Artefact approval**. The Task should not be running, and approving the Artefact
releases it. It may then stop again. That depends on the staffing plan. The plan
sets what is sensitive, and so `/approve` may say nothing is waiting. That is a
correct answer. It is not a failure.

`artefact-2@2,artefact-3@1` is one answer. A Task may work from several
documents, and the menu takes a list.

Each file question also takes a reference. The reference is shown on its row.
You can type it instead of the row number. That matters here, and **a version's
row number moves when approved.** Approved versions list above drafts. An old
number can pick the wrong document. It can do so silently. Naming `artefact-3@1`
says which one, and it works in any list order.

## The conditions come back and force a third version

Type these commands:

```text
/create-human-task         → "Submit the specification for consent and return the conditions"
                       · "Submit the approved specification and bring back the authority's written conditions."
                       · skip · 3 (Client Liaison) · 2
/artefact            → 1 · "Consent conditions" · 6 (other)
                       · "./scenario_harness/assets/hs-consent-conditions.txt"
                       · 3 · 1 (it answers the consent task)
                       · "Issued by the authority. Arturo submitted nothing."
/complete-human-task       → "Consent conditions returned." · artefact-4@1
/artefact            → 2 · 2 · "./scenario_harness/assets/hs-outline-spec-v3.txt" · 2
                       · "Amended for the consent conditions: tree protection, matching brickwork, rooflight not visible from the street."
/artefact            → 3 · 2 · 1 · "Check that every consent condition is reflected."
/artefact            → 4 · 1 · 1 · "All three conditions reflected; approved."
/artefact            → 6 · 2
/artefacts
/timeline
```

The ending makes one point. `@3` starts unreviewed. That holds even though `@2`
was approved. Approval is bound to exact bytes. So it cannot follow a document
forward, and check the final view. It should show three versions. Each version
should have its own decision.

## What to verify

Check each point:

- `/workers` shows one `Participation approval` Human.
- It shows two `Participation task` Humans.
- Each file re-check reports a matching hash.
- That holds for all four documents.
- The author's self-decision attempt is refused.
- The refusal names the assigned reviewer.
- The menu never offered that choice.
- Completing the Liaison's task as another person is refused.
- That refusal names the owner.
- The menu never offered that either.
- The specification lists three versions.
- The three versions have three different hashes.
- Each version has a **separate** review state.
- Each version has its own signed decision.
- `/tasks` shows **Blocked — awaiting Artefact approval** first.
- That is before the comments are accepted.
- The Task runs only afterwards.
- `/human-task <id>` names the Liaison as owner.
- It lists the returned document as output.
- `/timeline` reconstructs the order of events.
- The order is: brief in, specification sent back.
- Then: re-issued, approved, issued out.
- Then: comments back, conditions back.
- Last: third version approved.

## What this does not claim

- Arturo sent nothing. It submitted, emailed, and published nothing.
- Both outward legs are a person carrying a file.
- `/create-human-task` does not notify the named person.
- The `open:` link is inert here. “Inert” means it does nothing.
- No review server runs under `npm run ui`.
- Attaching proves which bytes were reviewed.
- It does not prove the drawing is buildable.
- It does not prove the specification is complete.
- It does not prove the consent is real.
- The engineer's comments are synthetic files.
- The consent conditions are synthetic files too.
- The operator supplied both files.
- Arturo did not obtain or verify them.
- Arturo did not check them against a source.
- Every Task result is `Unverified model synthesis`.
- That means AI made it and no one checked it.
- No structural design in it is engineering advice.
- No span or foundation depth is advice either.
- No consent reading in it is advice.
- Registering a Human Worker proves little.
- It does not authenticate that person.
- “Authenticate” means prove who they are.
- It does not establish professional authority.


## Exact-version review (from old Scenarios 023 and 029)

- Signed review binds exact hashed bytes. Reject version 1, then approve corrected version 2 only.
- Approval never carries forward to a changed version. A hash proves identity, not quality or truth.

## Safe completion condition

Stop after all four points:

1. All four documents are attached. Their hashes are verified.
2. The Principal Architect decided each version separately. `@1` was sent
   back. `@2` and `@3` were approved.
3. The two Human Tasks show the Liaison's work. The Liaison carried work
   out. The Liaison brought documents back.
4. `/timeline` can reconstruct the sequence.

Do not build from anything here. Do not submit for consent from it, and do not
instruct an engineer from it. Qualified people must check real drawings first.
They must check the real structural design. They must check the real consent
conditions.