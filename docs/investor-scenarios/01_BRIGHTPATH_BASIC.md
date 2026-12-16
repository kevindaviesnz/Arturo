# Level 1 — BrightPath Studio

## One Function, one team, one Task

**Time:** approximately six minutes.

**Purpose:** show Arturo's simplest useful operating loop without Events,
Delegation, Memory, Human Tasks, or model escalation.

## Before the meeting

From `cli/`, start a fresh isolated state (if you ran this demo before, clear
the folder first or pick a new folder name so `/overview` starts empty):

```bash
rm -rf .data/investor-01-brightpath && mkdir -p .data/investor-01-brightpath
ARTURO_DATA_DIRECTORY=.data/investor-01-brightpath \
ARTURO_RUNTIME_DATABASE_PATH=.data/investor-01-brightpath/runtime.db \
npm run ui
```

Check two things before you present:

- The configured local model is available. Run `/model`; the model in use is
  listed first and marked "in use now".
- Run `/model-routing`. If external escalation is configured, model-assisted
  suggestions can call a paid provider when local output fails validation — and
  will fail outright if that provider is unavailable. Turn escalation off for a
  demonstration unless you intend to show it.

## Opening

Run:

```text
/overview
```

Point out that the state is honestly empty.

## 1. Walk through the four-step guided setup

Type `/setup` (or `/enterprise` — on a fresh database, both launch the same
four-step guided setup):

```text
/setup
```

### Step 1 of 4 — Business, mission, and owner

Answer the prompts one screen at a time:

1. **Business name:** `BrightPath Studio`
2. **What it exists to do:** `Help independent professionals explain their services clearly to prospective customers.`
3. **Owner:** press Enter to accept your name, or type another name.
4. **Recovery email:** optional — type an email or press Enter to skip.
5. **Owner password:** enter a password (at least 8 characters, hidden as you
   type) and confirm it.

Arturo displays a one-time offline **recovery code** (used only if you ever
forget the owner password) and moves straight into Step 2.

Say:

> Nothing here is a switch to memorise. The Enterprise gives durable identity,
> mission, and a named owner with real sign-in controls. It is not an agent or
> a temporary chat.

### Step 2 of 4 — Ongoing Business Functions

Arturo tells you which model it will use to suggest Business Functions
(`ollama`, local only — nothing leaves this computer). Choose `1` to continue.

Arturo proposes ongoing Functions one at a time. **The suggestions are
model-generated, so their exact names vary between runs.** For each suggestion:

- Choose `1` (**Keep it**) for one or two Functions you want, then choose `1`
  (**AI allowed**) for permissions (you can also mark a Function `2` People only
  or `3` Locked so AI never touches it).
- Choose `2` (**Leave it out**) for any you do not need. *(If you leave out
  every suggestion, Arturo asks you to name your own — e.g. `Customer Insight`
  with objective `Turn supplied customer questions into clear, bounded service insights without inventing market evidence.`)*

Say:

> An ongoing Function describes something the company must remain capable of
> doing. It persists even if the Worker or model changes.

### Step 3 of 4 — People and AI Workers

1. When asked **Just you?**, choose `1` (**Just me**), then `1` (**Continue as
   <your name>**). Arturo records you as the person who gives go-aheads and
   signs off work.
2. For each AI-allowed Function, Arturo proposes an AI worker (for example,
   `"<Function> drafter"`). Choose `1` to add it, or `2` to give it your own
   name.

Say:

> Governed work waits for a named person. On a one-person company, that person
> is the founder — and every AI worker is attached to a specific Function rather
> than floating loose.

### Step 4 of 4 — Create your first bounded Task

At **Put your team to work**, choose `1` (**Write your first Task now**) and
describe the work in plain words:

> BrightPath Studio helps independent professionals write clear service-page
> content. Its standard package includes a 45-minute discovery call, a first
> draft, and one revision. It does not include website design, technical setup,
> or publishing. Using only these supplied facts, identify the three most
> important points the service page should make clear to prevent customers from
> misunderstanding what is included. Do not claim customer research.

*(Alternatively, choose `3` to finish setup first, inspect `/workers` and
`/functions`, and then run `/task` to create the Task.)*

## 2. Inspect the team and approve the Task

Show the business state and wait until the Task reaches approval:

```text
/functions
/workers
/tasks
```

Wait until the Task shows **Blocked — awaiting approval** (or **Awaiting
approval**). The approval chain is created when the runtime picks the Task up, a
moment after it is queued — running `/approvals` immediately after creating the
Task will correctly report that there is nothing there yet.

Then inspect the pending approval and give the go-ahead:

```text
/approvals
/approve <task-id>
```

*(Because you are signed in as the owner from Step 1, `/approve <task-id>` uses
your signed-in identity directly and asks for your password if needed.)*

## 3. Inspect the result and sign it off

Wait for the local model to finish, then inspect the full Task record:

```text
/task inspect <task-id>
```

Finally, review the finished draft through the sign-off gate:

```text
/signoff
```

Read the **`Check before signing:`** notes and the draft text, then reply `yes`
to sign it off (or `set aside` if you would not accept it).

## What to explain

- Arturo selected a Worker by required capability, and says which and why.
- The Task has an instruction, status, Worker, routing reason, and result.
- Work waited for a named person before it ran. Approval authorised the
  execution boundary, not the eventual answer.
- The result is labelled as model synthesis rather than verified research, and
  unsigned drafts stay quarantined until a person signs them off.
- Completion means the model finished; it does not mean every conclusion is
  correct.
- No external action was taken.

## Close

Say:

> That is Arturo at its simplest: mission, enduring capability, a proposed and
> accepted team, human go-ahead and sign-off, bounded work, and an inspectable
> result. Everything in the later demonstrations adds operational control around
> this same loop.

## Stop here when

Use this as the entire demonstration when the investor wants only the product
idea or time is limited. Do not introduce advanced terminology unless asked.

## If something goes wrong

- If you press `Esc` during `/setup`, anything already saved is kept — type
  `/setup` again to resume right where you left off.
- If `/task` says the Function has no Worker assigned, finish Step 3 of `/setup`
  or run `/staff` to attach an AI worker.
- If Function suggestions fail with a provider error, external escalation is
  enabled and the provider is unavailable. Show `/model-routing` and explain the
  budget boundary honestly, or disable escalation and retry.
- If the Task stays queued rather than reaching approval, the staffed Workers
  may not cover the capability the Task needs; `/task inspect` names it.
- If the local model is unavailable, show `/tasks`, explain that the durable
  Task remains inspectable, and use a clearly labelled rehearsal state.
- If the output is poor, inspect it honestly (or choose `set aside` in
  `/signoff`). Do not rerun until it looks good without disclosing the retry.

## Investor takeaway

Arturo is not merely a prompt box. It gives AI work organisational ownership,
explicit routing, human authority, durable state, and inspectable evidence —
and asks for what it needs in plain language rather than demanding flags.
