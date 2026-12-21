# Arturo MVP happy path

This walkthrough exercises the current native terminal from organisational design through governed execution and accountable human work.

## 1. Install and configure

From `cli/`:

```bash
npm install
npm run build
npm run test:run
```

The local approval signing key auto-provisions in Arturo's data directory on first run, so
you do **not** need to configure `.env` manually just to walk through this guide.
For server or CI setups, you can optionally supply explicit 32+ character secrets
in an untracked `.env` (or `APPROVAL_SIGNING_SECRET_FILE` outside Arturo's data
directory; see [configuration.md](./configuration.md)):

```dotenv
APPROVAL_SIGNING_SECRET=<random non-placeholder value>
HUMAN_TASK_TOKEN_SECRET=<different random non-placeholder value>
RUNTIME_REPLAY_ATTESTATION_SECRET=<different random non-placeholder value>
API_SECRET_ENCRYPTION_KEY=<different random non-placeholder value>
ARTURO_HTTP_ALLOWED_HOSTS=
```

An empty HTTP allowlist denies outbound Worker HTTP access. Do not commit secrets.

Start Arturo, with the recommended model selected explicitly until the
runtime default is aligned:

```bash
# macOS / Linux
ARTURO_LLM_MODEL=qwen2.5:14b npm run ui
```

```powershell
# Windows PowerShell
$env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run ui
```

```bat
:: Windows cmd
set ARTURO_LLM_MODEL=qwen2.5:14b && npm run ui
```

Check Arturo reports `Local only (qwen2.5:14b)` — on the startup governance
line once a business exists, or under `/governance`.

## 2. Create the organisation

`/reset` is destructive and cannot be undone; use it only when clearing all
current local Arturo state is intended. The owner signs in, Arturo offers a
copy of signed records first (type `no copy` to skip it), and you confirm by
typing each business name exactly as prompted — or `wipe everything` when
there is no business. A bare `yes` deletes nothing. In a new, empty data
directory, skip `/reset` entirely.

```text
/enterprise create "Koru Toys" --mission "Help children learn safely through imaginative play."
/function create "Product Evaluation" --enterprise "Koru Toys" --objective "Assess proposed learning products against supplied educational, accessibility, and safety evidence."
/function update "Product Evaluation" --description "Coordinates bounded product assessments and accountable release decisions without treating model output as verified evidence."
/enterprise inspect "Koru Toys"
/function inspect "Product Evaluation"
```

## 3. Staff the Function

Arturo will not create or run work until the Function is staffed with an AI
Worker and a person who can sign off. Registering Workers on their own does
not staff a Function — `/staff` does:

```text
/staff               → 2 (Add a person) · "Release Manager"
                       · 1 (Sign off work and give go-aheads)
                       → 7 (Have AI workers suggested)
                       · yes to each Worker it proposes
/workers
/function start "Product Evaluation"
/function inspect "Product Evaluation"
```

The AI Worker names `/staff` proposes are model-generated, so they differ
every run. Wait for **Staffing applied** before continuing.

## 4. Add deterministic Governance

```text
/governance policy add "Product analysis requires release review" --effect require-approval --capability "analysis"
/governance policy inspect "Product analysis requires release review"
```

## 5. Create and approve bounded work

```text
/task create "Using synthetic assumptions only, analyse the evidence required before a children's learning product can proceed to prototyping. Separate educational, accessibility, safety, privacy, and manufacturing questions." --job "Product Evaluation" --type general
/tasks
/approvals
/approval-status <task-id>
/approve <task-id> --as "Release Manager"
```

Replace `<task-id>` with Arturo's ID. Approval authorises execution; it does not validate the eventual answer.

Wait for the local model to finish, then inspect and sign off (or set aside) the result using `/task` → `2` (**Look at one task in full**) or directly:

```text
/tasks
/task inspect <task-id>
/signoff
/timeline
```

## 6. Record an accountable human decision

```text
/create-human-task "Decide prototyping readiness" "Review the synthetic assessment and record whether evidence is sufficient for a prototype decision."
/human-tasks
/complete-human-task <human-task-id> "Return for revision; component dimensions, materials, age range, cleaning requirements, and disability-informed review are missing." --as "Release Manager"
/human-task <human-task-id>
```

## 7. Inspect operating state

```text
/events
/memory
/health "Product Evaluation"
/function inspect "Product Evaluation"
/overview
```

Health reports Arturo's operational evidence, not external business truth. Human-entered Memory is an assertion, and unverified model synthesis must remain excluded from autonomous learning.

## Completion check

The exercise is complete when the Function, policy decision, approval, Human Task attribution, Events, and Timeline are traceable. No external publication, email, product release, or evidence verification has occurred.
