# Scenario 012 — Fashion Research, Design, Human Handoffs, and Costing

> **Advanced, manually-run scenario.** This one is different, and you run it
> by hand. A script cannot supply what it needs, and it needs Web Search set
> up. Or it needs a dated evidence file instead, and it also needs a person.
> That person makes the real SVG design files. SVG is a file type for
> drawings. Later steps check those exact files, and they hash them and gate
> on them. A hash is a fingerprint for a file, and a gate is a check that can
> stop work. So there is no auto-captured transcript. None sits in
> `evidence/archive/` for this scenario, and you supply the files yourself.
> You may also supply the search setup. The other scenarios are simpler. They
> use `/task create`, then `/approve`. Those runs are captured automatically.
> This one is not.

## What this scenario proves

Threadline Fashion is a fake business. In Arturo, a business is called an
**Enterprise**. This scenario follows one design, from evidence to costing.
Costing means working out what materials will cost.

1. An authorised AI **Worker** searches public sources. A Worker does work
   in Arturo. It can be AI or a person. The search uses Arturo's governed
   Web Search path. “Governed” means Arturo keeps the approval and check
   records.
2. A second AI Worker turns evidence into design briefs. A brief is a
   short plan for a garment. A garment is an item of clothing.
3. A person creates real files. The files hold drawings. They also hold
   written specifications. A specification says sizes and materials.
4. A second person reviews the exact file versions.
5. Only after approval, a third AI Worker gets the files. It then works
   on materials and costs.

Arturo supports each step, and it supports governed search. It saves dated
source captures, and it supports ordered handoffs. A handoff passes work from
one Worker to the next, and it supports named human ownership. It supports file
references, and it supports version hashes. It supports exact approval after
output is made. And it releases the costing step only if the review passes. That
last part is conditional release. “Conditional” means it happens only if a
condition is met.

Important limits remain:

- Web Search returns public titles, URLs, and snippets. A snippet is a
  short extract from a page. Search does not open result pages. It does
  not sign into social platforms. It does not bypass their access rules.
  “Bypass” means get around a block.
- Snippets are unverified. Other people wrote them. Arturo has not checked
  them. Check key claims at the original source.
- Arturo cannot get current supplier prices on its own. A price source
  must be connected. Or you must supply prices as an **Artefact**. An
  Artefact is explained next. The Cost Analyst must list missing prices.
  It must not invent them.

## What an Artefact is

An Artefact is Arturo's record of a real file, and it can also record an HTTPS
file reference. HTTPS is the secure form of a web link. Arturo records:

- a stable ID and exact version, such as `artefact-2@1`;
- the Enterprise and file kind;
- the creator and source **Function** or **Human Task**. A Function is one
  area of work. A Human Task is a job for a person, not for AI;
- the file location and media type. Media type means the file format;
- the local file size and SHA-256 hash. The hash is the file fingerprint.
  If the file changes, the hash changes;
- its human review state and signed decision.

Arturo does not copy the file, and it does not upload the file. A local file
must stay at the recorded path. A path is the file's location on disk.

Some files can pass to a later AI Worker. Checked local text can pass. Checked
local SVG can pass. They pass as bounded data. “Bounded” means limited in size
and scope. Other files are metadata-only. Metadata is data about a file, not its
contents, and that covers binary images and PDFs. It also covers remote URLs,
and the AI sees facts about them. It does not see what is inside them.

## Start with isolated data

Run Arturo from `cli/`. Use a separate data directory. A directory is a folder.
Separate data keeps this exercise apart, and it will not mix with your other
work:

```bash
mkdir -p .data/fast-fashion
ARTURO_DATA_DIRECTORY=.data/fast-fashion ARTURO_RUNTIME_DATABASE_PATH=.data/fast-fashion/runtime.db npm run ui
```

Do not use `/reset` lightly. It wipes that data directory for good, and you
cannot undo it. Skip it if the folder holds work you want to keep. If you do
reset, type each business name exactly as prompted. Or type `wipe everything`
when there is no business, and a bare `yes` deletes nothing.

## Configure governed Web Search

Arturo supports two search providers. A provider is the service that runs
the search. One is the official
[Brave Web Search API](https://api-dashboard.search.brave.com/documentation/services/web-search).
The other is an operator-controlled
[SearXNG Search API](https://docs.searxng.org/dev/search_api.html)
endpoint. An endpoint is the address Arturo sends requests to.
“Operator-controlled” means you run it yourself, and Arturo reads this
setup when it starts.

The two providers are:

- Brave Search API, using `BRAVE_SEARCH_API_KEY`. That key is a secret.
  Treat it like a password. Do not share it;
- a SearXNG service you run yourself. It must have JSON search turned on.
  JSON is a plain data format.

For Brave Search, add this to `cli/.env`:

```dotenv
ARTURO_WEB_SEARCH_PROVIDER=brave
BRAVE_SEARCH_API_KEY=replace-with-your-key
ARTURO_WEB_SEARCH_MAX_CALLS_PER_SESSION=5
ARTURO_WEB_SEARCH_MAX_RESULTS=5
ARTURO_WEB_SEARCH_TIMEOUT_MS=12000
ARTURO_WEB_SEARCH_ALLOWED_DOMAINS=
ARTURO_WEB_SEARCH_BLOCKED_DOMAINS=
```

For a local SearXNG service:

```dotenv
ARTURO_WEB_SEARCH_PROVIDER=searxng
ARTURO_SEARXNG_URL=http://127.0.0.1:8080
ARTURO_WEB_SEARCH_MAX_CALLS_PER_SESSION=5
ARTURO_WEB_SEARCH_MAX_RESULTS=5
```

Restart Arturo after you edit `.env`. Then check the safety boundary:

```text
/web-search
/capabilities web-research
```

This boundary is fail-closed, and that means it stops if setup is unsafe. It
does not guess. It does not carry on anyway.

Do not run the live-search version yet. First, `/web-search` must report `Ready:
yes`. If it does not, stop. Fix the setup. Or use the offline fallback at the
end.

## 1. Create the Enterprise

Type the setup command. Follow the prompts shown after each arrow:

```text
/enterprise          → 1 · "Threadline Fashion"
                       · "Turn supplied fashion evidence into reviewable designs and bounded cost estimates while keeping people in control."
                       · skip
```

## 2. Register the Workers

You need five Workers. Three are AI. Two are people, and the two people have
different jobs. The creator makes files offline. “Offline” means outside Arturo,
on the computer, and the reviewer decides on exact versions.

Add each Worker in two steps. First, name it and give it a role. Use
`/add-ai-worker` or `/add-human-worker`. Then use `/refine-worker`. That
gives the Worker its specialisation. Specialisation means its narrow focus.

The role lists are numbered. On the person flow, `4` opens the full list, and
the `creator` role lives in that full list.

Type:

```text
/add-ai-worker       → "Trend Evidence Researcher" · researcher
/refine-worker       → "Trend Evidence Researcher"
                       · "Use only Arturo-captured Web Search evidence. Name each source URL, separate snippets from inference, and label missing evidence."

/add-ai-worker       → "Design Brief Creator" · creator
/refine-worker       → "Design Brief Creator"
                       · "Create garment briefs only from the preceding evidence. State audience, silhouette, materials, dimensions still needed, and unresolved questions."

/add-human-worker    → "Design File Creator" · 4 · creator · skip
/refine-worker       → "Design File Creator"
                       · "Creates the actual text-and-image design files and records exact Arturo Artefact versions."

/add-human-worker    → "Design Approver" · 2 (reviews work before it goes out) · skip
/refine-worker       → "Design Approver"
                       · "Checks each exact design version, its written specification, and its hash before approving or rejecting it."

/add-ai-worker       → "Material Cost Analyst" · analyst
/refine-worker       → "Material Cost Analyst"
                       · "Calculate only from approved dimensions, quantities, waste assumptions, and supplied prices. Never invent a price."
```

Check the result:

```text
/workers
/workers inspect "Design File Creator"
/workers inspect "Design Approver"
```

`/workers` should show all five Workers. Check both people by name. Make sure
each role is right.

## 3. Create the ordered Workflow

A **Workflow** is a set of steps in a fixed order. This form is deterministic,
and that means it follows set rules every time. Arturo does not ask a model to
choose Workers, and it does not rename them. It does not reorder them.

Enter this as one command:

```text
/workflow create "Fast Fashion Production" --objective "Turn current captured fashion evidence into approved design files and a bounded material costing." --step "Trend Evidence Researcher" "Web search query: current recycled cotton oversized outerwear fashion trends" --step "Design Brief Creator" "Create two garment design briefs using only the preceding captured Web Search evidence. Preserve source URLs and label every assumption." --step "Design File Creator" "Create exact text-and-image SVG design files with dimensions and material specifications, then attach every version as an Artefact." --step "Design Approver" "Inspect and decide on every exact design Artefact version." --step "Material Cost Analyst" "Calculate material quantities and costs only from approved design specifications and supplied prices; list every missing input."
```

Start it with clear Enterprise ownership:

```text
/run fast-fashion-production "Use public search evidence only. Do not claim access to private social-media accounts or full source pages."
```

The Workflow runs one step at a time. Use these commands to watch it:

```text
/tasks
/task inspect <research-task-id>
/artefacts
/timeline
```

Before Arturo calls the model, it searches once. It filters the results.
“Filter” means it keeps allowed results only. Then it makes a local JSON
evidence Artefact. The research Function lists that Artefact. Look under `Input
Artefacts`. That is the exact evidence reference. Inspect it:

```text
/artefact inspect <web-evidence-artefact-id>
/artefact verify <web-evidence-artefact-id>@1
/web-search
```

The evidence file records key facts, and it records the provider and query. A
query is the search text, and it records when results were fetched. It records
allowed source URLs. It records titles and snippets. It also carries a warning.
The warning says snippets are not verified facts.

Check that warning is there. Do not treat snippets as proof.

## 4. Complete the Human design-file step

The first two AI Functions finish first. Then Arturo creates a Human Task. It
assigns the Task to `Design File Creator`, and a **Task** is one clear job.

Find the Human Task:

```text
/human-tasks
/human-task <human-task-id>
```

Now the person creates real files. They do this outside Arturo. SVG works well
here. One SVG file can hold a drawing, and it can also hold written material
specifications. Register every file against the Human Task:

```text
/artefact add "Look 01 design" --enterprise "Threadline Fashion" --kind design --file "./fashion-designs/look-01.svg" --created-by "Design File Creator" --human-task <human-task-id>

/artefact add "Look 02 design" --enterprise "Threadline Fashion" --kind design --file "./fashion-designs/look-02.svg" --created-by "Design File Creator" --human-task <human-task-id>
```

Copy the exact references Arturo gives you. Then complete the Task:

```text
/complete-human-task <human-task-id> "Created two SVG design files containing drawings, dimensions, material specifications, and waste assumptions." --as "Design File Creator" --artefact artefact-2@1,artefact-3@1
```

Completion carries those exact versions forward, and they move into the next
Workflow step. No other version moves with them.

## 5. Review the exact versions

Arturo now creates a human review Function, and it assigns it to `Design
Approver`. The versions move from `draft` to `awaiting_review`. That means they
now wait for review.

Inspect the review work:

```text
/tasks
/task inspect <review-task-id>
/artefact inspect artefact-2
/artefact verify artefact-2@1
/artefact inspect artefact-3
/artefact verify artefact-3@1
/approval-status <review-job-id>
```

The person opens the files, and they use the locations Arturo shows. They
compare each SHA-256 hash. The file hash must match Arturo's record. If both
versions are acceptable, approve:

```text
/approve <review-job-id> --as "<your name>"
```

If they are not acceptable, reject. Give a clear reason:

```text
/reject <review-job-id> "The written dimensions do not match the drawing." --as "<your name>"
```

This approval is a go-ahead for costing, and it is tied to exact versions. It is
not a vague thumbs-up, and an approved decision is signed. It is signed against
each exact version, and it is signed against the URI and hash. A URI is the
file's address or path. It is signed against the reviewer. It is signed against
the reason and time.

A changed design needs a new version. Register it like this:

```text
/artefact version artefact-2 --file "./fashion-designs/look-01-v2.svg" --created-by "Design File Creator" --notes "Corrected dimensions after review."
```

Approval never spreads to a new version. Approval of `artefact-2@1` never
silently approves `artefact-2@2`, and the new version needs its own review.

## 6. Inspect the costing handoff

The Cost Analyst Function appears late, and it appears only after review is
approved. Before that, it does not exist.

Inspect it:

```text
/tasks
/task inspect <costing-task-id>
```

The Function contains:

- the exact approved Artefact references;
- each name, URI, and media type;
- each hash, integrity state, and review state. Integrity means the file
  still matches its hash;
- bounded, checked SVG text. That text holds the written specifications;
- the instruction not to invent missing prices.

Prices may not be in the design files. Then the right result is simple. It gives
a quantity calculation, and it also lists missing price inputs. That is success,
not failure. Do not push the AI to guess prices.

To supply prices on their own, add a price list:

```text
/artefact add "Approved supplier price list" --enterprise "Threadline Fashion" --kind price-list --file "./fashion-inputs/supplier-prices.csv" --created-by "Design File Creator" --notes "Operator-supplied prices; check the source date before commercial use."
```

The next step is different. `/task create` below does **not** use the Workflow,
and it belongs to a Function. A Function must be staffed first. Staffing gives a
Function its Workers. Your Workers exist already. But registering a Worker is
not staffing, and it does not assign the Worker to a Function.

So run `/staff` once. Accept its proposal. Do this before the next command. If
you skip it, Arturo refuses the Task. It says the Function "has no Worker
assigned to it".

Then create the costing Task:

```text
/staff

/task create "Calculate quantities and costs using only the approved designs and supplied price list. State the price date and list missing values." --input-artefact artefact-2@1,artefact-3@1,artefact-4@1 --after-artefact-approval artefact-2@1,artefact-3@1 --type general
```

## Manual Artefact review without a Workflow

You can also use the exact-version gate on its own. No Workflow is needed:

```text
/artefact submit artefact-2@1,artefact-3@1 --reviewer "Design Approver" --notes "Check drawing, written dimensions, material, and construction assumptions."

/artefact review artefact-2@1,artefact-3@1 --decision approve --as "Design Approver" --notes "Approved for bounded costing."
```

This path creates a Human Task for the review. Use `/human-tasks` to find it.
Use `/artefact inspect` to check the record.

## What to verify

Check each point:

- `/workers` shows three AI Workers. It also shows two Human Workers.
- `/human-task <id>` names the human owner. Later, it lists exact output
  Artefacts.
- `/artefact verify <id>@<version>` checks the hash. It reports whether
  the local file still matches.
- `/task inspect <review-task-id>` lists the exact design versions.
- `/approval-status <review-job-id>` names `Design Approver`. It shows
  who made the decision.
- `/artefact inspect <id>` shows the signed review state. It shows it for
  that version only.
- The costing Function does not exist early. It appears only after the
  review Function is approved.
- `/timeline` preserves the ordered handoffs. The **Timeline** is Arturo's
  record of what happened, in order.

## What this does not claim

Read these limits with care:

- Governed Web Search happened only if two things hold. First,
  `/web-search` reported ready. Second, the Function records
  `External tools used: web-search`. If either is missing, do not claim
  a governed search.
- Snippets do not prove Arturo opened full pages. They do not prove it
  read them. They do not prove it verified them.
- Arturo did not sign into social media. It did not bypass a platform
  rule.
- No supplier price is current on its own. It needs a dated, trusted
  source. That source must be supplied.
- An AI design brief is unverified model synthesis. That means the AI
  made a draft. No one has checked it yet.
- A valid hash proves one thing only. It proves which bytes were
  reviewed. Bytes are the exact contents of a file. A hash does not prove
  design quality. It does not prove who owns the copyright. It does not
  prove legal compliance. It does not prove the design will sell.
- Human registration does not prove identity. It does not prove
  professional authority. Names in Arturo are records, not ID checks.
- Arturo does not publish the design. It does not order material. It does
  not contact a supplier.

## Offline fallback

No search provider may be set up. Then do not fake it. Do not ask the model to
pretend it searched. Supply a dated evidence file instead:

```text
/artefact add "Dated fashion trend notes" --enterprise "Threadline Fashion" --kind evidence --file "./fashion-inputs/trend-notes.txt" --created-by "Design File Creator" --notes "Operator-supplied evidence; no live search was performed."
```

Create a second Workflow. Its first step does not search:

```text
/workflow create "Fast Fashion Production Offline" --objective "Turn supplied dated fashion evidence into approved design files and a bounded material costing." --step "Trend Evidence Researcher" "Summarize only the supplied dated evidence and label every assumption." --step "Design Brief Creator" "Create two garment design briefs using only the preceding supplied evidence." --step "Design File Creator" "Create exact text-and-image SVG design files with dimensions and material specifications, then attach every version as an Artefact." --step "Design Approver" "Inspect and decide on every exact design Artefact version." --step "Material Cost Analyst" "Calculate material quantities and costs only from approved design specifications and supplied prices; list every missing input."
```

Then start it by its normalised name. “Normalised” means lower-case, with
hyphens:

```text
/run fast-fashion-production-offline --input-artefact artefact-1@1
```

Keep the two versions apart. Live search is one demonstration. Offline evidence
is another. Their provenance must not get mixed. Provenance means where the
evidence came from.

## Safe completion condition

Stop after these four things:

1. The design files and hashes are recorded.
2. The named person approved or rejected the exact versions.
3. The final AI used supplied values only. It listed missing data.
4. The Timeline can rebuild the sequence.

Do not publish the design yet. Do not make the garments. Do not order material.
Do not call the costs current. First, authorised people must check the real
files. They must check the evidence and prices, and they must check rights and
legal duties too.
