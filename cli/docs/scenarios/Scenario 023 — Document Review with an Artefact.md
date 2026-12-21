# Scenario 023 — Document review with an exact-version Artefact

## Goal and boundary

Civic Trust is a fake trust. In Arturo, a business is an **Enterprise**. One
named person must answer for each document choice. That person is the
**principal** for this exercise. Here, the Document Reviewer holds that
duty.

The trust wants a person to review one exact document. The review must cover
the exact bytes. Bytes are the exact contents of a file. The signed choice
must tie to that version. It must not drift to a changed copy.

This scenario uses a fake sample file. “Synthetic” means fake. Arturo
records the file. It hashes the file too. A hash is explained below. Arturo
does not copy the file. It does not upload, publish, or send it.

Treat this as a sandbox. A sandbox is a safe practice copy. It is not a real
document system. Do not use a real notice with real personal details.

“Governed” means Arturo keeps clear records. It records which version was
reviewed. It records who decided, why, and when.

Start Arturo first. Follow “Before running a scenario” in the scenario
README. Check that Arturo says `Local only (qwen2.5:14b)`. If it names
`llama3.2:latest`, stop and fix the start command.

## What an Artefact is

An **Artefact** is Arturo's record of a real file. It is not the file itself.
It holds a stable ID. It holds the exact version, such as `artefact-1@1`.
It holds the Enterprise and the kind. It holds who created it. It holds the
file location and media type. Media type says what kind of file it is.

It also holds a SHA-256 hash. A hash is a fingerprint for exact bytes. If
one byte changes, the fingerprint changes. So a hash can prove which bytes
were reviewed. It cannot prove the words are right.

The Artefact also holds its review state. It holds the signed decision too.
That decision belongs to one exact version only.

## Set up and staff the Function

A **Function** is one area of work. Here, it is Document Review. A **Worker**
does work in a Function. A Worker can be AI or a person. A **Task** is one
clear job.

Be careful with `/reset`. It wipes local Arturo data for good. You cannot
undo it. Skip it if you want to keep your work. Type each business name
exactly as asked. A bare `yes` deletes nothing.

Type these commands. Follow the prompts after each arrow:

```text
/reset               → type each business name exactly as prompted (or "wipe everything" if there is no business); a bare "yes" deletes nothing
/enterprise          → 1 · "Civic Trust"
                       · "Handle personal information carefully, with a person accountable for every published notice."
                       · skip
/function            → 1 · "Document Review"
                       · "Review exact document versions and record accountable decisions before use."
                       · skip
/add-human-worker    → "Document Reviewer" · 2 (reviews work before it goes out) · skip
/function start "Document Review"
/staff               → yes to each Worker it proposes
```

Say `yes` to each Worker Arturo proposes. This is called staffing the
Function. It gives the Function Workers who can do Tasks.

Check the names as you go. The Enterprise should be Civic Trust. The
Function should be Document Review. The human Worker should be Document
Reviewer. That person reviews work before it goes out.

## Register and verify the exact version

A sample file lives at `cli/scenario_harness/assets/privacy-notice.txt`.
That folder holds sample files for scenario guides. First, register the
file. “Register” means add its record to Arturo. Then check its stored hash.
The hash should match the file on disk.

Type these commands:

```text
/artefact add "Draft privacy notice" --enterprise "Civic Trust" --kind specification --file "./scenario_harness/assets/privacy-notice.txt" --created-by "Document Reviewer"
/artefacts
/artefact inspect artefact-1
/artefact verify artefact-1@1
```

Check each step as you go. `/artefacts` should list the new record.
`/artefact inspect artefact-1` should show its details. Look for the ID and
version. Look for the file location and hash.
`/artefact verify artefact-1@1` should confirm the hash still matches.

If verify fails, stop. The file may have changed. Do not review it as if it
were the same version.

## Submit and decide on the exact version

Now send the exact version for review. This creates work for a person. A
**Human Task** is a job for a person, not for AI. Then record the reviewer's
decision.

Type these commands:

```text
/artefact submit artefact-1@1 --reviewer "Document Reviewer" --notes "Check scope, retention, and rights statement."
/human-tasks
/artefact review artefact-1@1 --decision approve --as "Document Reviewer" --notes "Approved for use after a qualified legal check."
/artefact inspect artefact-1
/timeline
```

Check `/human-tasks` after you submit. It should show the review job. The
notes name three things to check. Scope means what the notice covers.
Retention means how long data is kept. The rights statement says what rights
people have.

The decision is signed against that exact version. It also ties to the URI,
hash, reviewer, reason, and time. A URI is the record's address in Arturo.
This signed decision is the sign-off. A named person accepted that exact
version. It is not a go-ahead to run a Task. No Task runs here.

A changed document needs a new version. Approving `artefact-1@1` never
approves `artefact-1@2`. Check `/artefact inspect artefact-1` at the end. It
should show the signed decision. Check `/timeline` to see the steps in
order.

## Safe completion condition

You have finished safely when:

- the exact bytes were hashed;
- a named person reviewed that version;
- the signed decision ties to that version; and
- nothing was copied, uploaded, published, or sent.

A valid hash proves which bytes were reviewed. It does not prove legal
compliance. “Compliance” means following the law. It does not prove quality
either. A qualified person must still check the real document before use.
