# Getting started

How to install Arturo and try it in two minutes. Once it starts, follow the
[First 15 Minutes guide](./first-15-minutes.md) or
[Your first Enterprise](../../docs/book/03-your-first-enterprise.md).

Arturo is open-source software that runs locally on your computer.

## What you need

- **Node.js 22.12 or later** (or Node 24 LTS; `node -v` to check);
- **npm** (included with Node.js); and
- **[Ollama](https://ollama.com/)** if you want free, private local AI models.

## 1. Install and try the pre-seeded sandbox (2 minutes)

From the `cli` directory:

```bash
npm install
ollama pull qwen2.5:14b   # recommended; 16 GB-class machine
# smaller machines: ollama pull llama3.2:latest (and set ARTURO_LLM_MODEL=llama3.2:latest below)
# macOS / Linux
ARTURO_LLM_MODEL=qwen2.5:14b npm run try
```

```powershell
# Windows PowerShell
$env:ARTURO_LLM_MODEL='qwen2.5:14b'; npm run try
```

```bat
:: Windows cmd
set ARTURO_LLM_MODEL=qwen2.5:14b && npm run try
```

Check Arturo reports `Local only (qwen2.5:14b)` — on the startup governance
line once a business exists, or under `/governance`. If it shows
`llama3.2:latest`, the variable did not reach Arturo.

The local approval signing key auto-provisions in Arturo's data directory on
first run, so you do **not** need to generate `.env` secrets just to try
Arturo. The human-task browser-link secret does not auto-provision, and
terminal Human Tasks do not need it.

`npm run try` opens a fictional one-lawyer practice in its own isolated
`.data/harbour` folder (leaving your main data untouched) and signs you in
automatically. Try:

```text
/overview
/approve task-1
/tasks
/signoff
/files
/me
/help
```

To stop Arturo, type `/exit`.

## 2. Start your own business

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

Run `/setup` to walk through the four guided steps: business name, mission, and
owner password (with a one-time recovery code); ongoing Business Functions;
staffing your team; and creating your first bounded task. Unless you sign in
first with `/sign-in`, include `--as "<your name>"` when approving work
(`/approve <task-id> --as "<your name>"`).

You can switch AI models at any time inside Arturo with `/model`. Local Ollama
models are free and stay on your computer. Cloud models are never used by
default, enforce a session call cap, and remain blocked for each business until
external models are explicitly allowed for that business.

## 3. Optional private settings (`cli/.env`)

Copy the safe placeholder template if you want to configure custom settings
(model overrides, governed Web Search, outbound HTTP host allowlists, or
explicit server/CI secrets):

```bash
cp .env.example .env
```

`.env` is gitignored and must never be committed. Everything in `.env` is
optional and off by default. See [Configuration](./configuration.md) for
outbound web access, governed Web Search, and headless operation.

## 4. For contributors and server-style setups

If you are developing Arturo or running CI/server deployments, you can supply
explicit 32+ character secrets in `.env` (required for networked/server-style
runs; optional hardening locally) (or `APPROVAL_SIGNING_SECRET_FILE`
outside Arturo's data directory):

```dotenv
APPROVAL_SIGNING_SECRET=<random non-placeholder value>
HUMAN_TASK_TOKEN_SECRET=<different random non-placeholder value>
RUNTIME_REPLAY_ATTESTATION_SECRET=<different random non-placeholder value>
API_SECRET_ENCRYPTION_KEY=<different random non-placeholder value>
ARTURO_HTTP_ALLOWED_HOSTS=
```

Build and run the full test suite from `cli/`:

```bash
npm run build
npm run test:run
```

If `better-sqlite3` fails to build on install, confirm you are on Node.js 22+
with native build tools installed (Xcode Command Line Tools on macOS, or
`build-essential` and `python3` on Linux), then re-run `npm install`.

## Installed. What now?

- Follow the [First 15 Minutes guide (Solo Professional · v1.0.1)](./first-15-minutes.md).
- Explore the [command reference](./command-reference.md) or run `/help <command>` inside Arturo.
- Walk through [Your first Enterprise](../../docs/book/03-your-first-enterprise.md).
- Commands in the lessons are written without the `arturo ›` prompt — type only the command.
