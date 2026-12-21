# Scenario 017 — Public-sector FOI: delegation plus accountable human decision

## Goal and boundary

A Regional Council is the fake public body here. In Arturo, an organisation like
this is an **Enterprise**. FOI means freedom of information, and it is the
public's right to ask for official records.

The Council must frame one information request. “Frame” means set out its scope.
Scope means what is included and what is not. Two Functions share the work, and
a **Function** is one area of work. Then a named officer decides on redactions.
A redaction is a part blacked out before release.

Arturo has no records system here, and it cannot read email. It has no document
store, and nothing is released. Nothing is redacted. Nothing is sent. Do not
paste real requests. Do not paste real records.

## Create, staff, and start two Functions

Start Arturo first, as the scenario README shows. Check that it says `Local only
(qwen2.5:14b)`.

A **Worker** does work in a Function, and a Worker can be AI or a person. A
**Task** is one clear job.

Each scenario may start with `/reset`. This wipes your local Arturo data for
good, and you cannot undo it. Skip `/reset` if you want to keep your work. A
bare `yes` deletes nothing.

Type the setup commands. Follow the prompts shown after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Regional Council"
                       · "Answer information requests lawfully, on time, and with the right redactions decided by a person."
                       · skip
/function            → 1 · "FOI Intake"
                       · "Frame the scope and search terms for an information request."
                       · skip
/function            → 1 · "FOI Response"
                       · "Prepare a bounded response outline and route redaction decisions to an accountable officer."
                       · skip
/add-human-worker    → "Information Officer" · 1 (signs off sensitive work) · skip
/function start "FOI Intake"
/function start "FOI Response"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. Do this across both Functions, and
this is called staffing. It gives each Function Workers who can do Tasks.

## Delegate scope framing to Intake

**Delegation** means one Function asks another to do a job. Here, FOI Response
asks FOI Intake. Intake drafts the search scope. Response stays accountable.
Accountable means it still owns the outcome, and Delegation does not pass the
blame away.

Type:

```text
/delegation request "Draft the search scope for a request about roadworks spending in the last financial year: likely record types, date range, teams to ask, and terms that need a human to confirm before searching. Do not claim access to any records." --from "FOI Response" --to "FOI Intake"
/delegation list
/delegation inspect <delegation-id>
/approve <task-id> --as "<your name>"
/task inspect <task-id>
```

Wait first. Run `/tasks` until the Task says **Blocked — awaiting approval**.
Only then approve it. Arturo needs a moment to set up the approval record. If
you act too soon, it may say there is nothing to approve yet.

Copy two IDs from the delegation output. Copy the delegation UUID. A UUID is a
long unique ID code. Copy the Task ID too. Use them in place of
`<delegation-id>` and `<task-id>`.

The delegated Task is held for a decision. Approve it so it can run. Your
approval is a go-ahead, and it lets the Task **run**. It is not a sign-off.
Sign-off means a named person reads finished work and accepts it. Here, the
Information Officer signs off sensitive work.

Read the full result with `/task inspect <task-id>`. Check it:

- It should list likely record types.
- It should give a date range.
- It should name teams to ask.
- It should flag terms a person must confirm.
- It must not claim it searched any records.

## Record the accountable decision

Now record the officer's decision. A **Human Task** is a job for a person, not
for AI:

```text
/create-human-task "Decide FOI redaction approach" "Review the drafted scope. Decide which categories need redaction review, what must be withheld pending legal advice, and the statutory deadline. Do not release anything."
/complete-human-task <human-task-id> "Scope accepted for search only. Personal data and third-party commercial terms need redaction review before any release; confirm the statutory deadline." --as "Information Officer"
/human-task <human-task-id>
/timeline
```

Check the record. It should name the Information Officer, and it should say the
scope is for search only. It should flag personal data for review, and it should
flag business terms for review too. It should ask for the legal deadline to be
confirmed. That deadline comes from the statute. A statute is the law that sets
the rules.

Nothing in this step releases a record. Release needs a later decision.

## Safe completion condition

You have finished safely when:

- delegation framed the scope;
- FOI Response kept accountability;
- a named officer recorded the redaction approach; and
- no record was searched, redacted, or released.

A qualified officer stays responsible, and they must apply the statute to the
real records. The draft scope alone decides nothing.
