# Scenario 029 — Standards document versioning and exact-version review

## Goal and boundary

The Standards Office is a fake office. In Arturo, the business is called an
**Enterprise**. Here, the Enterprise is the Standards Office.

A standard is a written rule. People follow it to do work safely. This
guide uses a cabling standard. Cabling means wires and how they are fitted.

The office will check one exact version. It will reject that version. Then
it will add a fixed version. It will approve the new version.

A version is one saved copy. Version 1 and version 2 may look almost the
same. They are still not the same file. Approval must bind to one exact
copy. “Bind” means the decision sticks to that copy only.

The file is made of bytes. Bytes are the small units in a computer file.
If one byte changes, the file has changed. Arturo makes a hash of the file.
A hash is a short code made from the file. Change the file, and the hash
changes too.

Use synthetic sample documents only. “Synthetic” means fake. This is a
sandbox: a safe practice copy. Arturo hashes the samples. It does not
publish them. It does not send them to anyone.

The Standards Approver is the **principal** here. That means this named
person is in charge of the decision. The work is governed. That means
Arturo keeps the approval and check records.

Approval and sign-off are not the same. A go-ahead lets work run. Sign-off
comes later. A named person reads the finished item and accepts it. Here,
the review decision is about one exact document version.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Standards Review. A
**Worker** does work in a Function. A Worker can be AI or a person. A
**Task** is one clear job.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Standards Office"
                       · "Publish only exactly-reviewed document versions, with a named approver on the record."
                       · skip
/function            → 1 · "Standards Review"
                       · "Review exact document versions and record signed decisions before publication."
                       · skip
/add-human-worker    → "Standards Approver" · 2 (reviews work before it goes out) · skip
/function start "Standards Review"
/staff               → yes to each Worker it proposes
```

Be careful with `/reset`. It wipes the current local Arturo data for good, and you
cannot undo it, so skip `/reset` if you want to keep your work; a bare
`yes` deletes nothing.

Say `yes` to each Worker Arturo proposes; this is called staffing, and it
gives the Function Workers who can do Tasks.

## Register v1, review it, and reject it

An **Artefact** is a saved item in Arturo. Here, the Artefact is the cabling
standard. Each version of it gets its own record.

Sample files live at `cli/scenario_harness/assets/standard-v1.txt` and
`…/standard-v2.txt`.

Type these commands:

```text
/artefact add "Cabling standard" --enterprise "Standards Office" --kind specification --file "./scenario_harness/assets/standard-v1.txt" --created-by "Standards Approver"
/artefact submit artefact-1@1 --reviewer "Standards Approver" --notes "Check scope and safety clauses."
/artefact review artefact-1@1 --decision reject --as "Standards Approver" --notes "Safety clause omits isolation before work."
```

First, Arturo adds version 1. It should be `artefact-1@1`. The `@1` means
version 1. Then you send it for review. Then the approver rejects it.

Check the reason. The safety clause leaves out a key step. A clause is one
rule in the document. The missing step is isolation before work. Isolation
means cutting power or contact first. That helps keep workers safe.

## Register the corrected version and approve it

Now add the fixed copy as version 2. Type these commands:

```text
/artefact version artefact-1 --file "./scenario_harness/assets/standard-v2.txt" --created-by "Standards Approver" --notes "Added isolation-before-work safety clause."
/artefact inspect artefact-1
/artefact verify artefact-1@2
/artefact submit artefact-1@2 --reviewer "Standards Approver" --notes "Re-review corrected safety clause."
/artefact review artefact-1@2 --decision approve --as "Standards Approver" --notes "Isolation clause now present; approved for publication after a qualified check."
/artefact inspect artefact-1
/timeline
```

Check each step as you go. Inspect the Artefact. Verify version 2. Send
version 2 for review. Then approve version 2.

Rejecting `artefact-1@1` never carries forward. It does not reject version
2. Approving `artefact-1@2` binds only to those bytes. It does not approve
version 1. It does not approve a later edit.

Each decision is signed for its exact version. Arturo records the version.
It records the URI. A URI is the item's address or name in the system. It
records the hash. It records the reviewer, the reason, and the time.

Check `/timeline` at the end. It should show both decisions in order.

## Safe completion condition

You have finished safely when:

- version 1 was rejected for the stated reason;
- the fixed version 2 was approved; and
- each decision is bound to a specific SHA-256 hash.

SHA-256 is the kind of hash Arturo uses here. A valid hash proves which
bytes were reviewed. It does not prove the standard is correct. A qualified
person must still check it before any real use.
