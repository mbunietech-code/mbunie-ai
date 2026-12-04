<p align="center"><img src="frontend/public/assets/logo-full.png" alt="Mbunie AI" width="320"></p>

# Mbunie AI

Mbunie AI runs on the **Bajuun** model. A ChatGPT-style **Chat** and a Codex-style **Code** agent in one app, running on your own computer with
local Ollama models. The server creates real projects, edits files, runs commands and tests, and shows
every change as a diff. The assistant introduces itself as Mbunie AI (model: Bajuun); change this under
`"assistant"` in `server/config.json`.

## Run

```bash
cd ~/Documents/Mbunie\ Ai/mbunie-ai
(cd frontend && npm install && npm run build)    # once, and after every change to the web page
python3 server/mbunie_server.py
```

Open http://127.0.0.1:8765. The page connects to the server by itself and lists your Ollama models.
Ollama must be running (`ollama serve`). While developing the web page, run `npm run dev` in `frontend/`
and open http://localhost:5173; with the Python server off it gives a **demo mode** with simulated replies.

## Accounts and tokens

Everyone signs in. New people register with name, email and password and confirm their email with a 6-digit
code (sent through Hostinger SMTP from `support@mt.co.tz`). Forgotten passwords are reset by email code.

- **Usage limits (like Claude and Codex):** every reply uses the real number of tokens the model read and wrote,
  counted against two limits from the person's plan:
  - a **5-hour limit**: the window starts with the first message and the tokens come back 5 hours later;
  - a **weekly limit**: resets every **Tuesday at 00:00 East Africa Time** (`limits` in `server/config.json`).
  When a limit is reached, the person is told when it resets. Plans (`plans` in `server/config.json`) set both
  limits; admins can change someone's plan, set custom limits or reset their usage in **Admin → Limits**.
- **Superadmins** (`superadmins` in `server/config.json`, at most 5; now `support@mt.co.tz`) never spend tokens,
  see the **Admin** page (people, plans, usage; change limits, disable, reset password, delete).
- **Code is open to everyone** (`"code_access": "all"`; set `"superadmin"` to limit it). For members it is fenced in:
  - their projects live in `projects/users/<id>/`, and they cannot open other folders;
  - their commands run in a **bubblewrap sandbox**: the system is read-only, `/home` is empty apart from their
    own project, no server secrets are passed in, and the network is off unless the environment allows internet;
  - their web fetches cannot reach this computer or the local network;
  - tasks, approvals, pull requests and "Apply" only work for the person who owns the task.
  Superadmins work without the sandbox and can open any folder.
- **Upgrade plan** sends the request by email to `support_email`. Edit the plans (name, price, `five_hour`, `weekly`, features)
  in `server/config.json`; there is no online payment.
- Each person's chats and tasks are kept separately, even on a shared computer.

Email setup (once):

```bash
python3 server/mbunie_server.py --set-smtp-password      # stored in server/.smtp-password, only you can read it
python3 server/mbunie_server.py --test-email you@example.com
```

Set or reset any password on the server, including a superadmin's: `python3 server/mbunie_server.py --set-password EMAIL`.
Accounts live in `server/data/users.db`.

## Adding a project

In **Code → Environments → Add project** (or "+ Add project…" in the project menu under the message box):

- **From a repository:** paste a git URL (for example `https://github.com/user/app.git`), optionally a branch.
  Members can clone public `https://` repositories (or private ones with a token in the URL); local and
  local-network addresses are refused.
- **From this device:** choose a folder or a `.zip` file on your computer or phone. Folders are zipped in the
  browser, leaving out `node_modules`, build output and virtual environments. Uploads are unpacked safely (no
  paths outside the project, no symlinks) and become a git repository if they are not one already. Limit:
  `max_upload_mb` (300) in `server/config.json`.

Members' projects go to `projects/users/<id>/`. Every git command the server runs on a member's project also runs
inside the sandbox, so hooks or settings inside an uploaded `.git` folder cannot reach the rest of the computer.

## Use it from other devices on your network

```bash
python3 server/mbunie_server.py --lan
```

The server prints the address to open on your phone or laptop (for example `http://192.168.118.200:8765`).
People sign in with their own accounts. Set `"lan": true` in `server/config.json` to always start in network mode.

The firewall (ufw) is on, so allow the port for your local network once:

```bash
sudo ufw allow from 192.168.118.0/24 to any port 8765 proto tcp
```

Only superadmins can use Code, because it writes files and runs commands on this computer.

## Two sections

Switch with **Chat | Code** at the top of the sidebar.

| Section | What it does |
|---|---|
| **Chat** | Plain conversation like ChatGPT: no tools, no project. Chat history, streaming replies, Stop, edit a message and resend, regenerate, copy, images (vision models), markdown with code highlighting, model picker |
| **Code** | An agent that works inside a project: reads and writes files, runs commands, shows a plan, a work log, approvals, diffs and terminal output |

## Code features

| Area | What's there |
|---|---|
| **Tasks** | "What are we building next?" composer with **Ask** and **Code**. Tasks / Code reviews / Archive tabs, status badges and diff stats |
| **Task options** | Environment (project), branch, run location (Local / Worktree), model, reasoning effort, **parallel attempts 1x–4x** (compared as Version 1–4), permissions, web access, **Goal mode** with success criteria, image attachments |
| **Task page** | Live plan checklist, "Working for Xs" log with commands, **approval cards** (Allow / Always allow / Deny), summary with a Testing section, Stop, follow-ups queued while the agent works, edit & resend, retry, **fork** |
| **Inspector** | **Diff** (collapse, discard/restore a file), **Terminal** output, **Preview** of your dev server; resizable and hideable |
| **Git** | Each Worktree task gets its own git worktree and branch (`bajuun/<task>-<n>`). **Apply changes to project** copies them into your folder. **Create PR** commits to the branch, and pushes plus opens a pull request when the project has a GitHub remote and `gh` is installed |
| **Code review** | Reviews changes without modifying files and reports P1/P2/P3 findings |
| **Automations** | Recurring tasks (hourly, daily, weekdays, weekly). They run while Bajuun is open in a browser |
| **Environments** | One per project: folder, branches, setup script, project instructions (AGENTS.md) |
| **Settings** | Theme, notifications, defaults, custom instructions, **memory** (used by Chat and Code), agent connection, usage, export |
| **Pro workflow** | Command palette (Ctrl K), slash commands (`/goal`, `/web`, `/attempts 3`, `/effort high`, `/model …`), `@` file mentions, rename, undo, collapsible sidebar |

## Projects

Projects live in `~/Documents/Mbunie Ai/projects/` (set `projects_dir` in `server/config.json`).

- An environment with an **empty repository field** becomes a new folder there with a fresh git repository.
  This is how you start a new project.
- Put an absolute path (for example `/home/pro/myapp`) to work on an existing folder.
- Existing folders in `projects/` appear as environments automatically.

The agent can only touch files inside the project. Dangerous commands (`rm -rf /`, `sudo`, `mkfs`, …) are blocked.
With **Ask before commands**, every command waits for your approval.

## Models

Mbunie AI has three models of its own, built with Ollama from the files in `modelfiles/`:

| Model | Use | Built from |
|---|---|---|
| **Nova** | Chat and coding, the default for both | `qwen2.5:3b` weights |
| **Baju** | Coding | `qwen2.5-coder:3b` weights |
| **Gao** | Research | `llama3.2:3b` weights |

Each Modelfile sets the model's name, owner (Mbunietech), developer (Amiri Bajuun) and working style, and
points at its weights by hash (`../models/blobs/sha256-...`), so the original names are no longer needed.
Rebuild a model after editing its Modelfile:

```bash
cd modelfiles && ollama create nova -f Nova.Modelfile
```

Only these three appear in the app. Set `"show_all_models": true` in `server/config.json` to list every Ollama
model. They are small (3B) models: fine for short tasks, slow on a CPU (1-3 minutes per agent step), and weak
in Swahili. Optional providers:

- **Claude** (Anthropic API): `pip install anthropic`, then store your key once and restart:
  `python3 server/mbunie_server.py --set-api-key anthropic` (saved in `server/.anthropic-key`, mode 600;
  `ANTHROPIC_API_KEY` also works). Claude Opus 5.5, Sonnet 5.5 and Haiku 5.5 appear in the model list
  (`anthropic.models` in `config.json`). Refusal fallbacks (`fallbacks: "default"`) are on for Opus and Sonnet.
- **ChatGPT** (OpenAI API): `python3 server/mbunie_server.py --set-api-key openai` (saved in `server/.openai-key`;
  `OPENAI_API_KEY` also works), then restart. With `openai.models` empty, every chat model your key can use is
  listed; name them in `openai.models` to show only those. Any OpenAI-compatible API works by changing `openai.base_url`.
- Claude and ChatGPT replies use real API token counts against the same usage limits, and the assistant says
  which model it is running on (for example "Claude Sonnet 5.5 by Anthropic, used through Mbunie AI").
  These calls are billed to your Anthropic or OpenAI account.

### Searching the web and adding data (no GPU needed)

The models' weights do not change, but Nova, Baju and Gao can look things up and keep what they read:

- **Search** (button under the Chat message box, on by default; Gao always searches): looks up Wikipedia
  (English and Swahili) and Google News, answers from those sources and shows them as numbered links [1], [2].
  Common Swahili question words are translated for the English search. For the whole web, add a free
  [Brave Search API](https://brave.com/search/api/) key as `brave_api_key` in `server/config.json`.
- **Knowledge** (superadmins: user menu → Knowledge): everything read during searches is stored (`auto_learn`), and
  you can add data yourself from a **whole website** (every page, robots.txt respected, menus removed; give the
  company name, e.g. "Mbunietech", so questions that name it find its pages), one page, a topic, or your own text /
  `.txt` file. `mt.co.tz` (Mbunietech) and `mbuniehub.com` (MbunieEduHub) are already learned; read them again
  from the same tab when the websites change. The models use it in every chat, even with Search off or without internet. Stored in
  `server/data/knowledge.db`.
- The Code agent gets a `web_search` tool when web access is on.

Small 3B models can still misread good sources, especially in Swahili; bigger models answer more reliably.

### Adding knowledge to a model later (fine-tuning)

To teach a model with your own data, train a LoRA adapter on its base weights (for example with Unsloth on a
free Colab GPU; this computer has no GPU), export it as GGUF, then add one line to its Modelfile and rebuild:

```
ADAPTER ./nova-lora.gguf
```

### Keeping the models inside Mbunie AI

Ollama keeps its models in `/usr/share/ollama/.ollama/models` by default. To move them into
`mbunie-ai/models/` and make Ollama use them from there, read and then run:

```bash
sudo bash scripts/move-models.sh
```

It copies the models (the old copy stays until you delete it), runs the Ollama service as your user,
and sets `OLLAMA_MODELS`. The server never serves `models/`, `scripts/` or `server/` to the browser.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl K` | Command palette |
| `N` | New task, or new chat in the Chat section |
| `/` | Focus the message box |
| `Enter` / `Shift Enter` | Send / new line |
| `Ctrl B` | Toggle sidebar |
| `Esc` | Stop the running task or reply, close dialogs |
| `?` | Show all shortcuts |

## Server API

The web page (React, in `frontend/`) talks to the server through [`frontend/src/lib/api.js`](frontend/src/lib/api.js)
(streaming; the request and event format is documented at the top of that file) and `lib/http.js` (JSON). Endpoints: `POST /api/run` and `POST /api/chat` (Server-Sent Events), `POST /api/approve`,
`POST /api/pr`, `POST /api/apply`, `GET /api/models`, `GET /api/projects`, `GET /api/health`.

## Files

| File | Purpose |
|---|---|
| `server/mbunie_server.py` | The server: serves the built web page (`frontend/dist`), runs the agent loop and chat, model providers, tools, git worktrees, diffs |
| `server/auth.py`, `server/mailer.py` | Accounts, sessions, tokens and email codes |
| `server/config.json` | Ports, projects folder, default models, timeouts, API keys |
| `frontend/` | The web page: React, Tailwind and Vite |
| `frontend/src/pages/`, `frontend/src/components/` | Screens and their parts |
| `frontend/src/context/`, `frontend/src/lib/` | App state, Code task store and server requests |
| `frontend/public/assets/` | Logo (mark, wordmark, full logo) and icons |
| `modelfiles/` | Nova, Baju and Gao: base weights, identity and style |

## Developer docs

API reference and frontend/backend guide: [docs/README.md](docs/README.md).
