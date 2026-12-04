#!/usr/bin/env python3
"""Mbunie AI server: serves the web UI and runs coding agents on real projects.

    python3 server/mbunie_server.py            # http://127.0.0.1:8765

Models:
  * Ollama (local, free)           - always on when Ollama is running
  * Claude (Anthropic API)         - needs `pip install anthropic` and ANTHROPIC_API_KEY
  * Any OpenAI-compatible API      - needs base_url, api_key and models in config.json

Projects live in `projects_dir` (config.json). Each environment in the UI maps to one
project folder; a missing folder is created and initialised as a git repository.
"Worktree" tasks run in their own git worktree so parallel attempts never collide.
"""

import argparse
import datetime
import difflib
import hmac
import html
import ipaddress
import json
import os
import posixpath
import re
import secrets
import shutil
import signal
import socket
import subprocess
import tempfile
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
UI_DIR = HERE.parent / "frontend" / "dist"  # the built React app (npm run build)
CONFIG_PATH = HERE / "config.json"
# API keys for Claude and ChatGPT live outside config.json (mode 600), set with --set-api-key anthropic|openai.
KEY_FILES = {"anthropic": HERE / ".anthropic-key", "openai": HERE / ".openai-key"}

DEFAULT_CONFIG = {
    "host": "127.0.0.1",
    "port": 8765,
    "projects_dir": "~/Documents/Mbunie Ai/projects",
    "default_model": "ollama:nova:latest",
    "default_chat_model": "ollama:nova:latest",
    # Mbunie AI's own models (built from modelfiles/). Other Ollama models are hidden unless show_all_models.
    "models": {
        "nova": {"name": "Nova", "role": "Chat and coding", "style": ""},
        "baju": {"name": "Baju", "role": "Coding",
                 "style": "You are the coding model: give correct, simple, well-structured code in fenced blocks."},
        "gao": {"name": "Gao", "role": "Research",
                "style": "You are the research model: explain topics in depth with headings and bullet points, compare "
                         "viewpoints, separate facts from opinions, never invent sources or numbers, and say clearly "
                         "when you are unsure or information may be out of date."},
    },
    "show_all_models": False,
    # Learning from the internet: web search for answers, and a knowledge base that keeps what was read.
    "auto_learn": True,        # store pages read during web searches so later answers can use them offline
    "brave_api_key": "",       # optional: whole-web search (https://brave.com/search/api/); Wikipedia + news work without it
    # Accounts: up to 5 superadmin emails (never charged, can use everything, password set on the server only)
    "superadmins": [],
    "signup_tokens": 20000,
    # Usage limits: a 5-hour window (starts with the first request) and a weekly allowance that resets on
    # weekly_reset_day at 00:00 in `timezone`. Each plan sets both; admins can override them per person.
    "limits": {"plan": "free", "timezone": "Africa/Dar_es_Salaam", "weekly_reset_day": "tuesday"},
    # Email for verification and password-reset codes. The password is NOT kept here: run
    # `python3 server/mbunie_server.py --set-smtp-password` (stored in server/.smtp-password, mode 600).
    "smtp": {"host": "smtp.hostinger.com", "port": 465, "user": "", "from_name": "Mbunie AI"},
    "support_email": "",
    "plans": [],
    "code_access": "superadmin",  # "superadmin" or "all"
    "assistant": {
        "name": "Mbunie AI",
        "model_name": "Bajuun",
        "owner": "Mbunietech",
        "developer": "Amiri Bajuun",
        "about": "Mbunie AI is an AI assistant for chatting and coding.",
    },
    "max_steps": 40,
    "command_timeout": 300,
    "max_tool_output": 12000,
    "ollama": {"url": "http://127.0.0.1:11434", "num_ctx": 8192, "keep_alive": "30m", "temperature": 0.2},
    "anthropic": {"api_key": "", "models": ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]},
    # models: [] lists the chat models your OpenAI key can use (GET /models); or name them, e.g. ["gpt-..."].
    "openai": {"base_url": "https://api.openai.com/v1", "api_key": "", "models": []},
    "blocked_commands": ["rm -rf /", "rm -rf ~", "rm -rf /*", "mkfs", "dd if=", ":(){", "shutdown", "reboot",
                         "> /dev/sd", "chmod -R 777 /", "sudo "],
}
IGNORED_DIRS = {".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".cache",
                "target", ".idea", ".vscode", "coverage", ".pytest_cache", ".mypy_cache"}


def load_config():
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    if CONFIG_PATH.exists():
        user = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        for k, v in user.items():
            if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                cfg[k].update(v)
            else:
                cfg[k] = v
    cfg["projects_dir"] = Path(os.environ.get("MBUNIE_PROJECTS_DIR") or cfg["projects_dir"]).expanduser().resolve()
    return cfg


CFG = load_config()


def api_key(provider):
    """Key for 'anthropic' or 'openai': config.json, then the environment, then server/.<provider>-key."""
    env = {"anthropic": "ANTHROPIC_API_KEY", "openai": "OPENAI_API_KEY"}[provider]
    key = CFG[provider].get("api_key") or os.environ.get(env, "")
    if not key and KEY_FILES[provider].exists():
        key = KEY_FILES[provider].read_text().strip()
    return key
PROJECTS = CFG["projects_dir"]
STATE_FILE = PROJECTS / ".bajuun" / "state.json"
STATE_LOCK = threading.Lock()
APPROVALS = {}  # approval id -> [threading.Event, allowed]


class AgentError(Exception):
    """A failure to report to the user as a task error."""


def now():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M")


def safe_name(name):
    return re.sub(r"[^A-Za-z0-9._-]+", "-", name.strip()).strip("-.") or "project"


# ==================================================================== state ==

def read_state():
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"workdirs": {}}


def write_state(state):
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
    tmp.replace(STATE_FILE)


# ====================================================================== git ==

# When a request belongs to a member, every git/grep command the server runs on their projects goes
# through the sandbox too: a project's .git/config or hooks can run programs, and those must never run
# with the server's own access.
SANDBOX = threading.local()
SAFE_ENV = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/tmp", "LANG": "C.UTF-8",
            "GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1"}


def run_cmd(argv, cwd, input=None, timeout=None):
    paths = getattr(SANDBOX, "paths", None)
    env = None
    if paths:
        argv = sandbox_argv(paths, getattr(SANDBOX, "net", False)) + ["--chdir", str(cwd)] + list(argv)
        env = SAFE_ENV
    return subprocess.run(argv, cwd=cwd, capture_output=True, text=True, input=input, env=env, timeout=timeout)


def sandboxed(owner, net=False):
    """Route this thread's git commands through the sandbox when `owner` is a member."""
    if owner is None:
        SANDBOX.paths = None
        return
    root = user_root(owner)
    root.mkdir(parents=True, exist_ok=True)
    SANDBOX.paths, SANDBOX.net = [str(root)], net


def git(cwd, *args, input=None):
    p = run_cmd(["git", "-c", "user.name=Mbunie AI", "-c", "user.email=support@mt.co.tz", *args], cwd, input=input)
    return p.returncode, (p.stdout + p.stderr).strip()


def is_git_repo(path):
    return (Path(path) / ".git").exists()


def has_commits(path):
    return git(path, "rev-parse", "--verify", "HEAD")[0] == 0


def user_root(owner):
    """Where a person's projects live: superadmins (owner None) use projects/, others projects/users/<id>/."""
    return PROJECTS if owner is None else PROJECTS / "users" / str(int(owner))


def project_dir(env, owner=None):
    repo = (env.get("repo") or "").strip()
    name = safe_name(env.get("name") or "project")
    if owner is None and name == "users":
        name = "users-project"  # projects/users/ holds everyone else's projects
    if repo.startswith(("/", "~")):
        path = Path(repo).expanduser().resolve()
        if owner is not None and not path.is_relative_to(user_root(owner).resolve()):
            raise AgentError("Only administrators can open folders outside their own projects. "
                             "Leave the repository field empty to create a project.")
        return path
    return (user_root(owner) / name).resolve()


def prepare_project(env, branch, emit, owner=None):
    """Make sure the project exists. New folders become fresh git repositories."""
    proj = project_dir(env, owner)
    created = not proj.exists()
    if created:
        proj.mkdir(parents=True)
        emit("step", {"text": f"Created a new project folder `{proj}`"})
    if not is_git_repo(proj):
        if created or not any(proj.iterdir()):
            git(proj, "init", "-b", branch or "main")
            (proj / ".gitignore").write_text("node_modules/\n.venv/\n__pycache__/\ndist/\nbuild/\n.env\n", encoding="utf-8")
            git(proj, "add", "-A")
            git(proj, "commit", "-m", "Initial commit (Mbunie AI)")
            emit("log", {"text": f"$ git init -b {branch or 'main'}\n✓ new repository"})
        else:
            emit("note", {"text": "This folder is not a git repository, so Bajuun works on it directly."})
            return proj, False
    elif not has_commits(proj):
        git(proj, "commit", "--allow-empty", "-m", "Initial commit (Mbunie AI)")
    return proj, True


def get_workdir(task, attempt, env, location, branch, emit, owner=None):
    key = f"{task}:{attempt}"
    with STATE_LOCK:
        state = read_state()
        info = state["workdirs"].get(key)
    if info and Path(info["workdir"]).exists():
        if info.get("owner") != owner and owner is not None:
            raise AgentError("This task belongs to someone else.")
        return info
    proj, is_git = prepare_project(env, branch, emit, owner)
    if location == "cloud":
        emit("note", {"text": "Cloud runs aren't available on this server, so this task runs in an isolated worktree on this computer."})
    if location in ("worktree", "cloud") and is_git:
        base_ref = next((r for r in (branch, f"origin/{branch}") if git(proj, "rev-parse", "--verify", r)[0] == 0), "HEAD")
        base = git(proj, "rev-parse", base_ref)[1]
        work_branch = f"bajuun/{task}-{attempt + 1}"
        wt = user_root(owner) / ".worktrees" / f"{safe_name(proj.name)}-{task}-{attempt + 1}"
        wt.parent.mkdir(parents=True, exist_ok=True)
        code, out = git(proj, "worktree", "add", "-b", work_branch, str(wt), base)
        if code != 0:
            raise AgentError(f"Could not create a git worktree: {out}")
        emit("log", {"text": f"$ git worktree add -b {work_branch} {wt}\n✓ isolated copy of {proj.name}@{base_ref}"})
        info = {"workdir": str(wt), "project": str(proj), "branch": work_branch, "base": base, "mode": "worktree",
                "git": True, "owner": owner}
    else:
        base = git(proj, "rev-parse", "HEAD")[1] if is_git else None
        cur = git(proj, "rev-parse", "--abbrev-ref", "HEAD")[1] if is_git else None
        info = {"workdir": str(proj), "project": str(proj), "branch": cur, "base": base, "mode": "local", "git": is_git,
                "owner": owner}
    with STATE_LOCK:
        state = read_state()
        state["workdirs"][key] = info
        write_state(state)
    return info


# ==================================================================== diffs ==

def parse_unified(text):
    files, cur = [], None
    for line in text.splitlines():
        if line.startswith("diff --git "):
            cur = {"path": None, "status": "M", "lines": [], "binary": False}
            files.append(cur)
            m = re.match(r"diff --git a/(.*) b/(.*)", line)
            if m:
                cur["path"] = m.group(2)
            continue
        if cur is None:
            continue
        if line.startswith("new file mode"):
            cur["status"] = "A"
        elif line.startswith("deleted file mode"):
            cur["status"] = "D"
        elif line.startswith("+++ ") and line[4:] != "/dev/null":
            cur["path"] = line[4:].removeprefix("b/")
        elif line.startswith("--- ") and cur["status"] == "D" and line[4:] != "/dev/null":
            cur["path"] = line[4:].removeprefix("a/")
        elif line.startswith("Binary files"):
            cur["binary"] = True
        elif line.startswith("@@") or cur["lines"]:
            cur["lines"].append(line)
    out = []
    for f in files:
        if not f["path"]:
            continue
        patch = "\n".join(f["lines"]) if not f["binary"] else "@@ -0,0 +0,0 @@\n Binary file"
        if len(patch) > 150_000:
            patch = patch[:150_000] + "\n ... (diff truncated)"
        out.append({"path": f["path"], "status": f["status"], "patch": patch})
    return out


def collect_diffs(info, snapshots):
    wd = info["workdir"]
    if not info.get("git"):
        # No git: diff the files Bajuun wrote against what they held before.
        out = []
        for rel, before in snapshots.items():
            p = Path(wd) / rel
            after = p.read_text(encoding="utf-8", errors="replace") if p.exists() else None
            if after == before:
                continue
            lines = list(difflib.unified_diff((before or "").splitlines(), (after or "").splitlines(), lineterm="", n=3))
            out.append({"path": rel, "status": "A" if before is None else "D" if after is None else "M",
                        "patch": "\n".join(lines[2:])})
        return out
    code, text = git(wd, "-c", "core.quotepath=off", "diff", info["base"], "--no-color", "--no-ext-diff", "--", ".")
    diffs = parse_unified(text) if code == 0 else []
    _, untracked = git(wd, "-c", "core.quotepath=off", "ls-files", "--others", "--exclude-standard")
    for rel in untracked.splitlines()[:200]:
        if not rel or any(part in IGNORED_DIRS for part in Path(rel).parts):
            continue
        p = Path(wd) / rel
        if not p.is_file() or p.stat().st_size > 300_000:
            continue
        _, d = git(wd, "diff", "--no-index", "--no-color", "--", "/dev/null", rel)
        for f in parse_unified(d):
            f["path"], f["status"] = rel, "A"
            diffs.append(f)
    return diffs


# ================================================================== sandbox ==

def sandbox_argv(writable, network):
    """bubblewrap prefix: read-only system, empty /home and /tmp, only `writable` folders writable."""
    args = ["bwrap", "--die-with-parent", "--new-session", "--unshare-all"]
    if network:
        args.append("--share-net")
    for p in ("/usr", "/etc", "/opt"):
        if os.path.isdir(p) and not os.path.islink(p):
            args += ["--ro-bind", p, p]
    for p in ("/bin", "/sbin", "/lib", "/lib64", "/lib32"):
        if os.path.islink(p):
            args += ["--symlink", os.readlink(p), p]
        elif os.path.isdir(p):
            args += ["--ro-bind", p, p]
    resolv = os.path.realpath("/etc/resolv.conf")
    if network and not resolv.startswith("/etc/") and os.path.exists(resolv):
        args += ["--ro-bind", resolv, resolv]
    args += ["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--tmpfs", "/home", "--tmpfs", "/root", "--tmpfs", "/run"]
    for p in dict.fromkeys(writable):
        args += ["--bind", p, p]
    return args


def is_private_url(url):
    """True when the URL points at this computer or the local network (blocks SSRF from members)."""
    host = urllib.parse.urlsplit(url).hostname or ""
    try:
        addrs = {ai[4][0] for ai in socket.getaddrinfo(host, None)}
    except OSError:
        return True
    for a in addrs:
        ip = ipaddress.ip_address(a.split("%")[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            return True
    return False


# ==================================================================== tools ==

TOOLS = {
    "list_files": ("List files and folders in the project (skips node_modules, .git and build output).",
                   {"path": ("string", "Folder relative to the project root, default '.'"),
                    "depth": ("integer", "How many levels deep, default 2")}, []),
    "read_file": ("Read a text file. Returns numbered lines.",
                  {"path": ("string", "File path relative to the project root"),
                   "offset": ("integer", "First line to read (1-based), optional"),
                   "limit": ("integer", "Maximum number of lines, optional")}, ["path"]),
    "search": ("Search the project for a regular expression. Returns matching lines as path:line:text.",
               {"pattern": ("string", "Regular expression to search for"),
                "path": ("string", "Folder to search in, default '.'")}, ["pattern"]),
    "write_file": ("Create a file or replace its entire contents. Parent folders are created.",
                   {"path": ("string", "File path relative to the project root"),
                    "content": ("string", "The complete file contents")}, ["path", "content"]),
    "edit_file": ("Replace one exact occurrence of old_string with new_string in a file. "
                  "old_string must match the file exactly (including indentation) and be unique.",
                  {"path": ("string", "File path relative to the project root"),
                   "old_string": ("string", "Exact text to replace"),
                   "new_string": ("string", "Replacement text")}, ["path", "old_string", "new_string"]),
    "run_command": ("Run a shell command in the project root (bash). Use it for installs, tests, linters, builds "
                    "and git. Do not start servers or watchers that never exit.",
                    {"command": ("string", "The command to run")}, ["command"]),
    "update_plan": ("Show your plan as a checklist. Call it before multi-step work and again whenever a step's "
                    "status changes. Status is pending, in_progress or done.",
                    {"items": ("array", "List of {text, status} objects")}, ["items"]),
    "web_search": ("Search the web (Wikipedia, news and, when configured, the whole web). Returns titles, links and text.",
                   {"query": ("string", "What to search for, in a few words")}, ["query"]),
    "fetch_url": ("Download a web page (documentation, an API reference) and return its text.",
                  {"url": ("string", "http(s) URL")}, ["url"]),
}
READ_TOOLS = ["list_files", "read_file", "search", "update_plan"]
WRITE_TOOLS = ["write_file", "edit_file", "run_command"]


def tool_schema(name):
    desc, params, required = TOOLS[name]
    props = {}
    for k, (typ, d) in params.items():
        props[k] = {"type": typ, "description": d}
        if typ == "array":
            props[k]["items"] = {"type": "object", "properties": {
                "text": {"type": "string"}, "status": {"type": "string", "enum": ["pending", "in_progress", "done"]}},
                "required": ["text", "status"]}
    return desc, {"type": "object", "properties": props, "required": required}


def tools_for(kind, web):
    names = READ_TOOLS + (["web_search", "fetch_url"] if web else [])
    if kind == "code":
        names += WRITE_TOOLS
    elif kind == "review":
        names += ["run_command"]
    return names


class Task:
    """Everything one /api/run request needs: the workdir, permissions and the event stream."""

    def __init__(self, req, emit):
        self.req = req
        self.emit = emit
        self.stopped = threading.Event()
        self.kind = req.get("kind") or "code"
        self.permissions = req.get("permissions") or "ask"
        self.snapshots = {}
        self.changed = False
        self.info = None
        self.proc = None
        self.tokens = 0  # prompt + output tokens used by the model, charged to the user afterwards
        self.owner = None  # None = superadmin (no sandbox); otherwise the user id, whose commands are sandboxed

    # ------------------------------------------------------------ helpers --
    @property
    def root(self):
        return Path(self.info["workdir"]).resolve()

    def path(self, rel):
        p = (self.root / (rel or ".")).resolve()
        if p != self.root and not p.is_relative_to(self.root):
            raise AgentError(f"Path '{rel}' is outside the project")
        return p

    def rel(self, p):
        return str(Path(p).relative_to(self.root)) if Path(p) != self.root else "."

    def limit(self, text):
        n = CFG["max_tool_output"]
        return text if len(text) <= n else text[: n // 2] + f"\n... [{len(text) - n} characters cut] ...\n" + text[-n // 2:]

    def approve(self, action, detail):
        if self.permissions in ("auto", "full"):
            return True
        if self.permissions == "readonly":
            return False
        aid = uuid.uuid4().hex[:10]
        slot = [threading.Event(), False]
        slot.append(self.owner)
        APPROVALS[aid] = slot
        self.emit("approval", {"id": aid, "action": action, "detail": detail})
        deadline = time.time() + 1800
        while not slot[0].wait(0.5):
            if self.stopped.is_set() or time.time() > deadline:
                break
        APPROVALS.pop(aid, None)
        return slot[1]

    def snapshot(self, p):
        rel = self.rel(p)
        if rel not in self.snapshots:
            self.snapshots[rel] = p.read_text(encoding="utf-8", errors="replace") if p.exists() else None

    def describe(self, name, args):
        a = args or {}
        return {
            "list_files": lambda: f"Listing `{a.get('path') or '.'}`",
            "read_file": lambda: f"Reading `{a.get('path')}`",
            "search": lambda: f"Searching for `{a.get('pattern')}`",
            "write_file": lambda: f"Writing `{a.get('path')}`",
            "edit_file": lambda: f"Editing `{a.get('path')}`",
            "run_command": lambda: "Running a command",
            "fetch_url": lambda: f"Reading {a.get('url')}",
            "web_search": lambda: f"Searching the web for `{a.get('query')}`",
        }.get(name, lambda: name)()

    # -------------------------------------------------------------- tools --
    def run_tool(self, name, args):
        if not isinstance(args, dict):
            return "Error: tool arguments must be a JSON object."
        if name not in tools_for(self.kind, self.req.get("web")):
            return f"Error: the tool '{name}' is not available in this mode."
        if name == "update_plan":
            items = [{"text": str(i.get("text", ""))[:200], "status": i.get("status") if i.get("status") in
                      ("pending", "in_progress", "done") else "pending"} for i in (args.get("items") or []) if isinstance(i, dict)]
            self.emit("plan", {"items": items})
            return "Plan updated."
        self.emit("step", {"text": self.describe(name, args)})
        try:
            return getattr(self, "t_" + name)(**args)
        except AgentError as e:
            return f"Error: {e}"
        except TypeError as e:
            return f"Error: wrong arguments for {name}: {e}"
        except OSError as e:
            return f"Error: {e.strerror or e}"

    def t_list_files(self, path=".", depth=2):
        base = self.path(path)
        if not base.is_dir():
            raise AgentError(f"'{path}' is not a folder")
        depth = max(1, min(int(depth or 2), 5))
        lines = []

        def walk(d, level):
            try:
                entries = sorted(d.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
            except OSError:
                return
            for e in entries:
                if e.name in IGNORED_DIRS or len(lines) > 400:
                    continue
                lines.append("  " * level + e.name + ("/" if e.is_dir() else ""))
                if e.is_dir() and level + 1 < depth:
                    walk(e, level + 1)
        walk(base, 0)
        return "\n".join(lines) or "(empty folder)"

    def t_read_file(self, path, offset=None, limit=None):
        p = self.path(path)
        if not p.is_file():
            raise AgentError(f"'{path}' does not exist")
        lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
        start = max(1, int(offset or 1))
        end = len(lines) if not limit else min(len(lines), start + int(limit) - 1)
        body = "\n".join(f"{i:>5}  {lines[i - 1]}" for i in range(start, end + 1))
        return self.limit(body or "(empty file)")

    def t_search(self, pattern, path="."):
        base = self.path(path)
        if self.info.get("git"):
            cmd = ["git", "grep", "-n", "-I", "-E", "--untracked", "-e", pattern, "--", self.rel(base)]
        else:
            cmd = ["grep", "-rnIE", *[f"--exclude-dir={d}" for d in IGNORED_DIRS], "-e", pattern, self.rel(base)]
        p = run_cmd(cmd, self.root)
        out = p.stdout.strip()
        return self.limit("\n".join(out.splitlines()[:200])) if out else "No matches."

    def t_write_file(self, path, content):
        p = self.path(path)
        if not isinstance(content, str):
            raise AgentError("content must be a string")
        if self.info["mode"] == "local" and not self.approve("write a file", f"{path} ({len(content)} characters)"):
            return "Denied: the user did not allow this write."
        if self.permissions == "readonly":
            return "Denied: read-only mode."
        self.snapshot(p)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content, encoding="utf-8")
        self.changed = True
        return f"Wrote {path} ({content.count(chr(10)) + 1} lines)."

    def t_edit_file(self, path, old_string, new_string):
        p = self.path(path)
        if not p.is_file():
            raise AgentError(f"'{path}' does not exist; use write_file to create it")
        text = p.read_text(encoding="utf-8", errors="replace")
        count = text.count(old_string)
        if not old_string or count == 0:
            raise AgentError("old_string was not found. Read the file again and copy the text exactly.")
        if count > 1:
            raise AgentError(f"old_string appears {count} times; include more surrounding lines to make it unique.")
        if self.info["mode"] == "local" and not self.approve("edit a file", path):
            return "Denied: the user did not allow this edit."
        if self.permissions == "readonly":
            return "Denied: read-only mode."
        self.snapshot(p)
        p.write_text(text.replace(old_string, new_string, 1), encoding="utf-8")
        self.changed = True
        return f"Edited {path}."

    def t_run_command(self, command):
        for bad in CFG["blocked_commands"]:
            if bad in command:
                return f"Denied: commands containing '{bad.strip()}' are blocked by the server configuration."
        if not self.approve("run a command", command):
            self.emit("log", {"text": f"$ {command}\n✗ not approved"})
            return "Denied: the user did not approve this command."
        env = {**os.environ, "CI": "1", "GIT_TERMINAL_PROMPT": "0", "PAGER": "cat", "NO_COLOR": "1"}
        argv = ["bash", "-c", command]
        if self.owner is not None:
            # Members' commands run in a sandbox: the system is read-only, /home is empty except their own
            # project, and no server secrets (API keys, SMTP password) are passed in the environment.
            net = bool((self.req.get("environment") or {}).get("internet")) or bool(self.req.get("web"))
            argv = sandbox_argv([self.info["workdir"], self.info["project"]], net) + argv
            env = {"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/tmp",
                   "LANG": os.environ.get("LANG", "C.UTF-8"), "TERM": "dumb", "CI": "1", "GIT_TERMINAL_PROMPT": "0",
                   "PAGER": "cat", "NO_COLOR": "1"}
        start = time.time()
        self.proc = subprocess.Popen(argv, cwd=self.root, stdout=subprocess.PIPE,
                                     stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, text=True,
                                     env=env, start_new_session=True)
        chunks = []
        reader = threading.Thread(target=lambda: chunks.append(self.proc.stdout.read()), daemon=True)
        reader.start()
        timed_out = False
        while self.proc.poll() is None:
            if self.stopped.is_set() or time.time() - start > CFG["command_timeout"]:
                timed_out = not self.stopped.is_set()
                try:
                    os.killpg(self.proc.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
                break
            time.sleep(0.2)
        reader.join(3)
        code = self.proc.wait(5) if self.proc.poll() is None else self.proc.returncode
        out = "".join(c for c in chunks if c).strip()
        self.changed = True
        mark = "✓" if code == 0 else "✗"
        tail = f"\n[timed out after {CFG['command_timeout']}s]" if timed_out else ""
        self.emit("log", {"text": f"$ {command}\n{self.limit(out)[-4000:]}{tail}\n{mark} exit code {code} ({time.time() - start:.1f}s)"})
        return self.limit(f"exit code {code}{tail}\n{out}")

    def t_web_search(self, query):
        import knowledge
        en, sw = knowledge.search_queries(str(query)[:200])
        results = knowledge.web_search(en or str(query)[:200], CFG.get("brave_api_key"), bool(sw), sw)
        if not results:
            return "No results."
        return self.limit("\n\n".join(f"[{i}] {r['title']}\n{r['url']}\n{r['text'][:1200]}" for i, r in enumerate(results, 1)))

    def t_fetch_url(self, url):
        if not str(url).startswith(("http://", "https://")):
            raise AgentError("url must start with http:// or https://")
        if self.owner is not None and is_private_url(url):
            raise AgentError("Addresses on this computer or the local network cannot be fetched.")
        req = urllib.request.Request(url, headers={"User-Agent": "MbunieAI/1.0 (+coding agent; fetches docs on request)"})
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read(2_000_000).decode(r.headers.get_content_charset() or "utf-8", "replace")
        raw = re.sub(r"(?is)<(script|style|noscript|svg).*?</\1>", " ", raw)
        text = html.unescape(re.sub(r"<[^>]+>", " ", raw))
        text = re.sub(r"[ \t]+", " ", re.sub(r"\n\s*\n+", "\n\n", text)).strip()
        return self.limit(text)


# ================================================================ providers ==

def parse_text_tool_calls(text, allowed):
    """Small local models sometimes write a tool call as JSON text instead of using the API."""
    calls, dec, i = [], json.JSONDecoder(), 0
    while (i := text.find("{", i)) != -1:
        try:
            obj, end = dec.raw_decode(text, i)
        except ValueError:
            i += 1
            continue
        i = end
        if isinstance(obj, dict) and obj.get("name") in allowed:
            args = obj.get("arguments", obj.get("parameters", {}))
            if isinstance(args, str):
                try:
                    args = json.loads(args)
                except ValueError:
                    continue
            if isinstance(args, dict):
                calls.append({"id": uuid.uuid4().hex[:12], "name": obj["name"], "args": args})
    return calls


def data_url_parts(url):
    m = re.match(r"data:(image/[\w.+-]+);base64,(.*)", url or "", re.S)
    return (m.group(1), m.group(2)) if m else (None, None)


class OllamaProvider:
    def __init__(self, model, system, tool_names, history, prompt, images, task):
        self.model, self.task, self.names = model, task, tool_names
        self.tools = [{"type": "function", "function": {"name": n, "description": tool_schema(n)[0],
                                                        "parameters": tool_schema(n)[1]}} for n in tool_names]
        self.messages = [{"role": "system", "content": system}] + history
        user = {"role": "user", "content": prompt}
        vision = re.search(r"llava|vision|vl|gemma3|moondream|minicpm", model) or (brand(model) or {}).get("vision")
        if images and vision:
            user["images"] = [data_url_parts(u)[1] for u in images if data_url_parts(u)[1]]
        elif images:
            user["content"] += "\n\n(The user attached images, but this model cannot see images.)"
        self.messages.append(user)

    def step(self, on_text):
        o = CFG["ollama"]
        body = {"model": self.model, "messages": self.messages, "stream": True, "keep_alive": o["keep_alive"],
                "options": {"num_ctx": o["num_ctx"], "temperature": o["temperature"]}}
        if self.tools:
            body["tools"] = self.tools
        req = urllib.request.Request(o["url"].rstrip("/") + "/api/chat", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"})
        content, calls = "", []
        try:
            with urllib.request.urlopen(req, timeout=1800) as r:
                for line in r:
                    if self.task.stopped.is_set():
                        break
                    if not line.strip():
                        continue
                    chunk = json.loads(line)
                    if "error" in chunk:
                        raise AgentError(f"Ollama: {chunk['error']}")
                    if chunk.get("done"):
                        counted = chunk.get("prompt_eval_count", 0) + chunk.get("eval_count", 0)
                        self.task.tokens += counted
                    msg = chunk.get("message", {})
                    if msg.get("content"):
                        content += msg["content"]
                        on_text(msg["content"])
                        if len(content) > 800 and content[-250:] in content[:-250]:
                            break  # small models can loop forever
                    for tc in msg.get("tool_calls") or []:
                        fn = tc.get("function", {})
                        args = fn.get("arguments") or {}
                        if isinstance(args, str):
                            try:
                                args = json.loads(args)
                            except ValueError:
                                args = {}
                        calls.append({"id": uuid.uuid4().hex[:12], "name": fn.get("name"), "args": args})
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")
            if "does not support tools" in detail and self.tools:
                self.tools = None
                return self.step(on_text)
            raise AgentError(f"Ollama error {e.code}: {detail[:300]}")
        except urllib.error.URLError as e:
            raise AgentError(f"Cannot reach Ollama at {o['url']}: {e.reason}. Start it with `ollama serve`.")
        if not locals().get("counted"):  # stream cut short: estimate ~4 characters per token
            self.task.tokens += (len(json.dumps(self.messages)) + len(content)) // 4
        if not calls:
            calls = parse_text_tool_calls(content, self.names)
        msg = {"role": "assistant", "content": content}
        if calls:
            msg["tool_calls"] = [{"function": {"name": c["name"], "arguments": c["args"]}} for c in calls]
        self.messages.append(msg)
        return content, calls

    def add_results(self, results):
        for call, result in results:
            self.messages.append({"role": "tool", "tool_name": call["name"], "content": result})

    def add_user(self, text):
        self.messages.append({"role": "user", "content": text})


class OpenAIProvider:
    def __init__(self, model, system, tool_names, history, prompt, images, task):
        self.model, self.task = model, task
        self.tools = [{"type": "function", "function": {"name": n, "description": tool_schema(n)[0],
                                                        "parameters": tool_schema(n)[1]}} for n in tool_names]
        content = [{"type": "text", "text": prompt}] + [{"type": "image_url", "image_url": {"url": u}} for u in images]
        self.messages = [{"role": "system", "content": system}] + history + [{"role": "user", "content": content}]

    def step(self, on_text):
        c = CFG["openai"]
        key = api_key("openai")
        body = {"model": self.model, "messages": self.messages, "stream": True,
                "stream_options": {"include_usage": True}}
        if self.tools:
            body["tools"] = self.tools
        req = urllib.request.Request(c["base_url"].rstrip("/") + "/chat/completions", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"})
        content, partial, counted = "", {}, 0
        try:
            with urllib.request.urlopen(req, timeout=1800) as r:
                for raw in r:
                    if self.task.stopped.is_set():
                        break
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:") or line == "data: [DONE]":
                        continue
                    chunk = json.loads(line[5:])
                    if chunk.get("usage"):
                        counted = (chunk["usage"].get("prompt_tokens") or 0) + (chunk["usage"].get("completion_tokens") or 0)
                    delta = (chunk.get("choices") or [{}])[0].get("delta", {})
                    if delta.get("content"):
                        content += delta["content"]
                        on_text(delta["content"])
                    for tc in delta.get("tool_calls") or []:
                        slot = partial.setdefault(tc.get("index", 0), {"id": "", "name": "", "args": ""})
                        slot["id"] = tc.get("id") or slot["id"]
                        fn = tc.get("function") or {}
                        slot["name"] += fn.get("name") or ""
                        slot["args"] += fn.get("arguments") or ""
        except urllib.error.HTTPError as e:
            if e.code == 401:
                raise AgentError("ChatGPT: the OpenAI API key is missing or invalid. Run "
                                 "`python3 server/mbunie_server.py --set-api-key openai` and restart the server.")
            if e.code == 429:
                raise AgentError("ChatGPT: rate limited or out of credit. Wait a moment, or check your OpenAI billing.")
            raise AgentError(f"OpenAI API error {e.code}: {e.read().decode('utf-8', 'replace')[:300]}")
        except urllib.error.URLError as e:
            raise AgentError(f"ChatGPT: could not connect to {c['base_url']}: {e.reason}")
        # Real counts from the final usage chunk; estimate (~4 characters per token) if the stream was cut short.
        self.task.tokens += counted or (len(json.dumps(self.messages, default=str)) + len(content)) // 4
        calls = []
        for slot in partial.values():
            try:
                args = json.loads(slot["args"] or "{}")
            except ValueError:
                args = None
            calls.append({"id": slot["id"] or uuid.uuid4().hex[:12], "name": slot["name"], "args": args})
        msg = {"role": "assistant", "content": content or None}
        if calls:
            msg["tool_calls"] = [{"id": c["id"], "type": "function",
                                  "function": {"name": c["name"], "arguments": json.dumps(c["args"] or {})}} for c in calls]
        self.messages.append(msg)
        return content, calls

    def add_results(self, results):
        for call, result in results:
            self.messages.append({"role": "tool", "tool_call_id": call["id"], "content": result})

    def add_user(self, text):
        self.messages.append({"role": "user", "content": text})


class AnthropicProvider:
    """Claude through the official Anthropic SDK, streaming, with tools and refusal fallbacks."""

    def __init__(self, model, system, tool_names, history, prompt, images, task):
        try:
            import anthropic
        except ImportError:
            raise AgentError("Claude needs the Anthropic SDK: run `pip install anthropic` and restart the server.")
        self.anthropic = anthropic
        self.client = anthropic.Anthropic(api_key=api_key("anthropic") or None)
        self.model, self.system, self.task = model, system, task
        self.tools = [{"name": n, "description": tool_schema(n)[0], "input_schema": tool_schema(n)[1],
                       "eager_input_streaming": True} for n in tool_names]
        content = []
        for u in images:
            media, data = data_url_parts(u)
            if data:
                content.append({"type": "image", "source": {"type": "base64", "media_type": media, "data": data}})
        content.append({"type": "text", "text": prompt})
        self.messages = [m for m in history if m["content"]] + [{"role": "user", "content": content}]
        effort = task.req.get("effort") or "medium"
        self.effort = effort if effort in ("low", "medium", "high") else "medium"
        # Server-side refusal fallbacks exist for Opus/Sonnet 5.x and Fable, not for Haiku.
        self.fallbacks = not model.startswith("claude-haiku")

    def step(self, on_text):
        a = self.anthropic
        for attempt in range(3):
            try:
                with self.client.beta.messages.stream(
                    model=self.model,
                    max_tokens=64000,
                    system=self.system,
                    messages=self.messages,
                    **({"tools": self.tools} if self.tools else {}),
                    betas=["server-side-fallback-2026-07-01"] if self.fallbacks else [],
                    extra_body={**({"fallbacks": "default"} if self.fallbacks else {}),
                                "cache_control": {"type": "ephemeral"}, "output_config": {"effort": self.effort}},
                ) as stream:
                    for event in stream:
                        if self.task.stopped.is_set():
                            break
                        if event.type == "text":
                            on_text(event.text)
                    response = stream.get_final_message()
                break
            except ValueError:
                # Tool input JSON the SDK could not parse at all: re-issue the turn (bounded).
                if attempt == 2:
                    raise AgentError("Claude produced an unreadable tool call three times in a row.")
            except a.AuthenticationError:
                raise AgentError("Claude: the API key is missing or invalid. Run "
                                 "`python3 server/mbunie_server.py --set-api-key anthropic` and restart the server.")
            except a.RateLimitError:
                raise AgentError("Claude: rate limited. Wait a moment and retry.")
            except a.APIStatusError as e:
                raise AgentError(f"Claude API error {e.status_code}: {e.message}")
            except a.APIConnectionError:
                raise AgentError("Claude: could not connect to the Anthropic API.")
        if self.task.stopped.is_set():
            return "", []
        u = response.usage
        self.task.tokens += (u.input_tokens or 0) + (u.output_tokens or 0) + (getattr(u, "cache_read_input_tokens", 0) or 0) \
            + (getattr(u, "cache_creation_input_tokens", 0) or 0)
        if response.stop_reason == "pause_turn":
            self.messages.append({"role": "assistant", "content": response.content})
            return self.step(on_text)
        if response.stop_reason == "refusal":
            raise AgentError("Claude declined this request.")
        text = "".join(b.text for b in response.content if b.type == "text")
        tool_uses = [b for b in response.content if b.type == "tool_use"]
        self.messages.append({"role": "assistant", "content": response.content})
        if tool_uses and response.stop_reason == "max_tokens":
            raise AgentError("A tool call was cut off by the output limit.")
        calls = [{"id": b.id, "name": b.name, "args": b.input if isinstance(b.input, dict) else None} for b in tool_uses]
        return text, calls

    def add_results(self, results):
        self.messages.append({"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": call["id"], "content": result,
             **({"is_error": True} if result.startswith(("Error:", "Denied:")) else {})}
            for call, result in results]})

    def add_user(self, text):
        self.messages.append({"role": "user", "content": text})


def anthropic_ready():
    try:
        import anthropic  # noqa: F401
    except ImportError:
        return False
    return bool(api_key("anthropic") or os.environ.get("ANTHROPIC_AUTH_TOKEN")
                or (Path.home() / ".config" / "anthropic").exists())


CLAUDE_NAMES = {"claude-fable-5-1": "Claude Fable 5.1", "claude-opus-5-5": "Claude Opus 5.5",
                "claude-sonnet-5-5": "Claude Sonnet 5.5", "claude-haiku-5-5": "Claude Haiku 5.5"}
CLAUDE_DETAILS = {"claude-fable-5-1": "Anthropic's most capable model", "claude-opus-5-5": "Most capable for hard work",
                  "claude-sonnet-5-5": "Fast and smart for everyday work", "claude-haiku-5-5": "Fastest, lowest cost"}
_OPENAI_MODELS = {"at": 0, "ids": []}


def openai_models():
    """The configured OpenAI models, or (when none are named) the chat models the key can use, cached 10 minutes."""
    if CFG["openai"]["models"]:
        return CFG["openai"]["models"]
    if time.time() - _OPENAI_MODELS["at"] < 600:
        return _OPENAI_MODELS["ids"]
    req = urllib.request.Request(CFG["openai"]["base_url"].rstrip("/") + "/models",
                                 headers={"Authorization": f"Bearer {api_key('openai')}"})
    ids = []
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            ids = sorted((m["id"] for m in json.load(r).get("data", [])), reverse=True)
    except (urllib.error.URLError, OSError, ValueError) as e:
        print(f"OpenAI: could not list models ({e}). Name them in config.json under openai.models.", flush=True)
    # Keep chat models; drop embeddings, audio, image, speech, moderation and dated snapshots.
    skip = re.compile(r"embed|whisper|tts|dall-e|image|audio|realtime|transcribe|moderation|search|instruct|-\d{4}-\d{2}-\d{2}$")
    ids = [m for m in ids if re.match(r"(gpt-|chatgpt-|o\d)", m) and not skip.search(m)]
    _OPENAI_MODELS.update(at=time.time(), ids=ids)
    return ids


def openai_name(model):
    return re.sub(r"^gpt", "GPT", model) if model.startswith("gpt") else model


def list_models():
    models = []
    try:
        with urllib.request.urlopen(CFG["ollama"]["url"].rstrip("/") + "/api/tags", timeout=3) as r:
            own, others = [], []
            for m in json.load(r).get("models", []):
                info = brand(m["name"])
                if info:
                    own.append({"id": "ollama:" + m["name"], "name": info["name"], "provider": "Mbunie AI",
                                "detail": info["role"]})
                elif CFG.get("show_all_models"):
                    others.append({"id": "ollama:" + m["name"], "name": m["name"], "provider": "Ollama (local)",
                                   "detail": m.get("details", {}).get("parameter_size", "")})
            order = list(CFG["models"])
            own.sort(key=lambda x: order.index(x["id"].split(":")[1]))
            models += own + others
    except (urllib.error.URLError, OSError, ValueError):
        pass
    if anthropic_ready():
        for m in CFG["anthropic"]["models"]:
            models.append({"id": "anthropic:" + m, "name": CLAUDE_NAMES.get(m, m), "provider": "Anthropic (Claude)",
                           "detail": CLAUDE_DETAILS.get(m, "Claude by Anthropic")})
    if api_key("openai"):
        for m in openai_models():
            models.append({"id": "openai:" + m, "name": openai_name(m), "provider": "OpenAI (ChatGPT)",
                           "detail": "ChatGPT by OpenAI"})
    return models


def make_provider(model_id, *args):
    provider, _, model = (model_id or CFG["default_model"]).partition(":")
    if provider == "ollama":
        return OllamaProvider(model, *args)
    if provider == "anthropic":
        return AnthropicProvider(model, *args)
    if provider == "openai":
        return OpenAIProvider(model, *args)
    raise AgentError(f"Unknown model '{model_id}'. Pick a model from the list (demo models only work in demo mode).")


# ==================================================================== agent ==

KIND_RULES = {
    "code": ("Complete the task by changing the project. Explore first, then edit, then verify by running "
             "the relevant tests, linters or build. For a brand-new project, scaffold it with sensible files "
             "(README, source, tests) instead of asking questions."),
    "ask": "Answer the question about this project. Read the code you need. Do not modify any files.",
    "review": ("Review the requested changes. Use `git diff`, `git log` and file reads to inspect them; you may run "
               "tests. Do not modify files. Report findings ordered by severity as **P1** (bug or security issue), "
               "**P2** (should fix), **P3** (nit), each with `file:line`, what is wrong and a concrete fix."),
}


def build_system(task, tool_names):
    req, info = task.req, task.info
    env = req.get("environment") or {}
    root = Path(info["workdir"])
    parts = [
        f"You are {CFG['assistant']['name']} (model: {(api_model(task.req.get('model', '').partition(':')[2]) or [None])[0] or (brand(task.req.get('model', '').partition(':')[2]) or {}).get('name') or CFG['assistant']['model_name']}), an autonomous coding agent developed by {CFG['assistant']['developer']}, under {CFG['assistant']['owner']} (which owns you), "
        "working inside a real project on the user's Linux computer.",
        f"Project: {env.get('name') or root.name} at {root}"
        + (f" (git branch {info['branch']})" if info.get("branch") else "") + f". Today is {now()}.",
        KIND_RULES.get(task.kind, KIND_RULES["code"]),
        "How to work:\n"
        "- All file paths are relative to the project root.\n"
        "- For work with several steps, call update_plan first with 3-7 short steps, and update it as steps finish.\n"
        "- Use edit_file for targeted changes to existing files and write_file for new files.\n"
        "- Keep the existing code style. Do not invent files or results you have not seen.\n"
        "- Never start long-running servers or watchers; they block the run.\n"
        "- If a command fails, read the error, fix the cause and try again.\n"
        "- Finish with a short markdown reply: `### Summary` (what you changed or found) and, if you ran checks, "
        "`### Testing` (each command with ✅ or ❌).\n"
        "- Reply in the same language the user writes in.",
    ]
    if req.get("goal"):
        parts.append(f"Goal mode: keep working until these success criteria are met: {req['goal']}")
    agents_md = root / "AGENTS.md"
    if agents_md.is_file():
        parts.append("Project instructions (AGENTS.md):\n" + agents_md.read_text(encoding="utf-8", errors="replace")[:6000])
    if env.get("instructions"):
        parts.append("Environment instructions:\n" + env["instructions"])
    if req.get("instructions"):
        parts.append("User's custom instructions:\n" + req["instructions"])
    if req.get("memory"):
        parts.append("Things to remember about the user:\n" + "\n".join(f"- {m}" for m in req["memory"]))
    for s in req.get("skills") or []:
        parts.append(f"Skill '{s.get('name')}' (use when: {s.get('description')}):\n{s.get('instructions')}")
    try:
        top = sorted(p.name + ("/" if p.is_dir() else "") for p in root.iterdir() if p.name not in IGNORED_DIRS)
        parts.append("Top-level files: " + (", ".join(top[:80]) or "(empty project)"))
    except OSError:
        pass
    parts.append("Available tools: " + ", ".join(tool_names) + ".")
    return "\n\n".join(parts)


def run_agent(task):
    req, emit = task.req, task.emit
    env = req.get("environment") or {}
    task.info = get_workdir(req["task"], int(req.get("attempt") or 0), env, req.get("location") or "worktree",
                            req.get("branch") or "main", emit, task.owner)
    if env.get("setup") and task.kind == "code" and not req.get("history"):
        emit("step", {"text": "Running the setup script"})
        task.t_run_command(env["setup"])
    names = tools_for(task.kind, req.get("web"))
    history = [{"role": "assistant" if m.get("role") == "assistant" else "user", "content": m.get("content") or ""}
               for m in req.get("history") or [] if m.get("content")]
    provider = make_provider(req.get("model"), build_system(task, names), names, history,
                             req.get("prompt") or "", req.get("images") or [], task)
    goal_checks = 0
    for _ in range(CFG["max_steps"]):
        if task.stopped.is_set():
            return
        text, calls = provider.step(lambda t: emit("token", {"text": t}))
        if task.stopped.is_set():
            return
        if calls:
            if text.strip():
                emit("retract", {})
            results = []
            for call in calls:
                if call["args"] is None:
                    results.append((call, "Error: the tool arguments were not valid JSON. Try again."))
                    continue
                results.append((call, task.run_tool(call["name"], call["args"])))
                if task.stopped.is_set():
                    return
            provider.add_results(results)
            if task.changed:
                for d in collect_diffs(task.info, task.snapshots):
                    emit("diff", d)
                task.changed = False
            continue
        if req.get("goal") and goal_checks < 2 and "GOAL MET" not in text:
            goal_checks += 1
            emit("retract", {})
            emit("step", {"text": "Checking the success criteria"})
            provider.add_user(f"Check each success criterion: {req['goal']}. If any is not met yet, keep working. "
                              "When all are met, reply with your final summary and start it with 'GOAL MET'.")
            continue
        return
    emit("note", {"text": f"Stopped after {CFG['max_steps']} steps (max_steps in server/config.json)."})


# ===================================================================== chat ==

CHAT_SYSTEM = ("{identity}\n\nYou are a helpful and knowledgeable assistant. Answer the user's question directly, "
               "clearly and accurately. Use markdown when it helps (lists, tables, code blocks with a language). "
               "If you are not sure about a specific fact, say so briefly at that point; never begin an answer by saying "
               "you do not know or cannot answer. Reply in the same language the user writes in, in clear standard "
               "Swahili when the user writes Swahili. "
               "Today is {date}.")


def brand(model):
    """Config entry for one of Mbunie AI's own models ('nova', 'nova:latest'), or None."""
    return CFG["models"].get((model or "").split(":")[0])


def api_model(model):
    """(display name, maker) for a Claude or ChatGPT model, or None for local models."""
    if model.startswith("claude-"):
        return CLAUDE_NAMES.get(model, model), "Anthropic"
    if re.match(r"(gpt-|chatgpt-|o\d)", model) or model in CFG["openai"]["models"]:
        return openai_name(model), "OpenAI"
    return None


def identity(model=""):
    """Who the assistant is. Small local models invent a maker unless they are told plainly."""
    a = CFG["assistant"]
    if api_model(model):
        name, maker = api_model(model)
        return (f"Identity: you are {a['name']}, an assistant app by {a['owner']} (developed by {a['developer']}). "
                f"{a['about']} In this conversation the app is running on {name}, a model made by {maker}. "
                f"{a['owner']} is also a company people ask about (its services, prices and contacts): answer those "
                f"questions from the sources you are given. If asked which model you are, say {name} by {maker}, "
                f"used through {a['name']}.")
    own = brand(model)
    n, m, owner, dev = a["name"], (own or {}).get("name") or a["model_name"], a["owner"], a["developer"]
    base = "" if own or not model else f" Technically {m} currently runs on the open-source model {model}."
    return (f"About you: your name is {n} and your model is {m}. You were developed by {dev}, under {owner}, "
            f"which owns you. {a['about']} Mention this only when the user asks who you are, who made you or who owns "
            f"you; otherwise just help with the question, using your own knowledge. Never say you were made by "
            f"Google, Anthropic, OpenAI, Alibaba or Meta, and never call yourself Gemma, Claude, ChatGPT, Qwen or "
            f"Llama. If asked about the technology underneath, you may say {m} is built on open-source models.{base}")


def identity_examples(model=""):
    """Short example exchanges; small models copy examples more reliably than rules."""
    a = CFG["assistant"]
    n, m, owner, dev = a["name"], (brand(model) or {}).get("name") or a["model_name"], a["owner"], a["developer"]
    return [
        {"role": "user", "content": "Who owns you?"},
        {"role": "assistant", "content": f"My owner is {owner}."},
        {"role": "user", "content": "Who developed you?"},
        {"role": "assistant", "content": f"I was developed by {dev}, under {owner}."},
        {"role": "user", "content": "Mmiliki wako ni nani?"},
        {"role": "assistant", "content": f"Mmiliki wangu ni {owner}."},
        {"role": "user", "content": "Nani alikutengeneza?"},
        {"role": "assistant", "content": f"Nimetengenezwa na {dev}, chini ya {owner}."},
        {"role": "user", "content": "Wewe ni nani?"},
        {"role": "assistant", "content": f"Mimi ni {n}, msaidizi wa AI ninayetumia model ya {m}. Nikusaidie nini leo?"},
    ]


def about_info():
    a = CFG["assistant"]
    info = {k: a.get(k, "") for k in ("name", "model_name", "owner", "developer", "about")}
    info["models"] = [{"id": k, **{f: v[f] for f in ("name", "role")}} for k, v in CFG["models"].items()]
    info["default"] = (brand(CFG["default_model"].split(":", 1)[-1]) or {}).get("name", "")
    return info


KB = None  # knowledge.Knowledge, created in main()


IDENTITY_Q = re.compile(r"\b(who (are|made|built|created|developed|trained|owns) you|your (name|owner|creator|developer|"
                        r"maker|model)|what (model|ai|llm) are you|which (company|model)|(created|made|built|developed) by|"
                        r"are you (chatgpt|gpt|claude|qwen|llama|gemini|openai|meta|google)|wewe ni nani|jina lako|"
                        r"mmiliki wako|nani (ali|aliye|ame)?ku(tengeneza|unda|buni)|(ume|uli)(tengenezwa|undwa|buniwa)|"
                        r"kampuni gani|model gani|developer wako|ni (chatgpt|claude|qwen|llama|gemini)|"
                        r"(wewe|je) ni (chatgpt|claude|qwen|llama|gemini))\b", re.I)
WHO_IS_DEV = re.compile(r"\b(who is amiri|amiri bajuun ni nani|nani ni amiri)\b", re.I)
SWAHILI = re.compile(r"\b(wewe|nani|ni|wako|yako|gani|je|hapana|uli\w+|ume\w+|mmiliki|kampuni|habari)\b", re.I)
OTHER_AI = re.compile(r"\b(chatgpt|gpt|claude|qwen|llama|gemini)\b", re.I)


def identity_reply(model, question):
    """A fixed answer for short questions about who made the assistant (Mbunie AI's own models only).
    Small models get this wrong too often, so these questions do not go to the model at all."""
    q = (question or "").strip()
    if not brand(model) or len(q) > 80 or not (IDENTITY_Q.search(q) or WHO_IS_DEV.search(q)):
        return None
    a = CFG["assistant"]
    n, m, owner, dev = a["name"], brand(model)["name"], a["owner"], a["developer"]
    sw = bool(SWAHILI.search(q))
    if WHO_IS_DEV.search(q):
        return (f"{dev} ndiye aliyetengeneza {n} (pamoja na models za {m}), chini ya {owner}." if sw else
                f"{dev} is the developer of {n} (including the {m} model), working under {owner}.")
    other = list(dict.fromkeys(OTHER_AI.findall(q)))
    lead = ""
    if other:
        lead = f"Hapana, mimi si {' wala '.join(other)}. " if sw else f"No, I'm not {' or '.join(other)}. "
    if sw:
        return (f"{lead}Mimi ni {n}, ninayetumia model ya {m}. Nimetengenezwa na {dev}, chini ya {owner}, "
                f"ambayo ndiyo mmiliki wangu. Nikusaidie nini leo?")
    return (f"{lead}I'm {n}, running on the {m} model. I was developed by {dev}, under {owner}, "
            f"which owns me. How can I help you today?")


def asks_identity(msgs):
    """The identity examples help only for questions about the assistant itself; elsewhere they get in the way."""
    return bool(IDENTITY_Q.search(question_text(msgs)))


def question_text(msgs):
    return (msgs[-1].get("content") or "").strip()


def gather_sources(msgs, web, emit, stopped):
    """Passages for the last question: from the knowledge base always, and from a live web search when `web`."""
    import knowledge
    question = (msgs[-1].get("content") or "").strip()
    if len(question) < 6:
        return []
    words = knowledge.keywords(question)
    # Follow-ups ("and his wife?") borrow the previous question's words.
    if len(words) < 3 and len(msgs) >= 3:
        question = f"{msgs[-3].get('content', '')} {question}"
        words = knowledge.keywords(question)
    sources = KB.search(question, 3) if KB else []
    if not web or stopped.is_set():
        return sources
    emit("status", {"text": "Searching the web"})
    en, sw = knowledge.search_queries(question)
    results = knowledge.web_search(en or question[:120], CFG.get("brave_api_key"), bool(sw), sw)
    picked, budget = [], 3600
    for r in results:
        size = 1500 if r["kind"] in ("wikipedia", "web") and not picked else 600
        text = knowledge.best_passages(r["text"], words, size) if r["kind"] != "news" else r["text"]
        if budget <= 0:
            break
        picked.append({**r, "text": text[:budget]})
        budget -= len(text)
        if CFG.get("auto_learn", True) and KB and r["kind"] in ("wikipedia", "web") and len(r["text"]) > 400:
            KB.add(r["url"], r["title"], r["text"], r["kind"], "auto")  # remember it for later questions
    known = {s["url"] for s in picked}
    return picked[:5] + [s for s in sources if s["url"] not in known][:1]


def chat_stream(req, emit, stopped):
    """Plain conversation: no tools, no project. Streams the reply as `token` events."""
    provider, _, model = (req.get("model") or CFG["default_model"]).partition(":")
    system = CHAT_SYSTEM.format(identity=identity(model), date=now())
    if (brand(model) or {}).get("style"):
        system += "\n\n" + brand(model)["style"]
    if req.get("instructions"):
        system += "\n\nThe user's custom instructions:\n" + req["instructions"]
    if req.get("memory"):
        system += "\n\nThings to remember about the user:\n" + "\n".join(f"- {m}" for m in req["memory"])
    msgs = [m for m in req.get("messages") or [] if m.get("role") in ("user", "assistant")]
    if not msgs or msgs[-1]["role"] != "user":
        raise AgentError("The conversation must end with a user message.")
    direct = identity_reply(model, question_text(msgs))
    if direct:
        emit("token", {"text": direct})
        return len(direct) // 4
    # Gao is the research model: it always searches the web. Nova and Baju search when "Search" is on.
    # Questions about the assistant itself never search: unrelated pages only confuse the answer.
    sources = [] if asks_identity(msgs) else gather_sources(msgs, bool(req.get("web")) or model.split(":")[0] == "gao",
                                                            emit, stopped)
    if sources:
        emit("sources", {"items": [{"n": i, "title": s["title"], "url": s["url"], "kind": s["kind"]}
                                   for i, s in enumerate(sources, 1)]})
        context = "\n\n".join(f"[{i}] {s['title']}\n{s['text']}" for i, s in enumerate(sources, 1))
        last = dict(msgs[-1])
        last["content"] = (f"{last.get('content') or ''}\n\n---\nSources (today is {now()}):\n{context}\n---\n"
                           f"{CFG['assistant']['owner']} is the company that owns you; questions about it are answered "
                           "from these sources. Answer the question above. Use only the sources that are about this question, cite them like "
                           "[1], and copy their specific details (names, services, prices, dates, contacts) exactly. "
                           "Ignore sources about other topics without mentioning them, and answer from what you know "
                           "when none fit. Do not start the answer by saying you do not know.")
        msgs = msgs[:-1] + [last]

    if provider == "ollama":
        o = CFG["ollama"]
        vision = re.search(r"llava|vision|vl|gemma3|moondream|minicpm", model) or (brand(model) or {}).get("vision")
        out = [{"role": "system", "content": system}] + (identity_examples(model) if asks_identity(msgs) else [])
        for m in msgs:
            item = {"role": m["role"], "content": m.get("content") or ""}
            if m.get("images"):
                if vision:
                    item["images"] = [data_url_parts(u)[1] for u in m["images"] if data_url_parts(u)[1]]
                else:
                    item["content"] += "\n\n(The user attached an image, but this model cannot see images.)"
            out.append(item)
        body = {"model": model, "messages": out, "stream": True, "keep_alive": o["keep_alive"],
                "options": {"num_ctx": o["num_ctx"], "temperature": 0.6, "repeat_penalty": 1.15}}
        used, reply = 0, ""
        r_ = urllib.request.Request(o["url"].rstrip("/") + "/api/chat", data=json.dumps(body).encode(),
                                    headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(r_, timeout=1800) as r:
                for line in r:
                    if stopped.is_set():
                        return
                    if not line.strip():
                        continue
                    chunk = json.loads(line)
                    if "error" in chunk:
                        raise AgentError(f"Ollama: {chunk['error']}")
                    if chunk.get("done"):
                        used = chunk.get("prompt_eval_count", 0) + chunk.get("eval_count", 0)
                    text = chunk.get("message", {}).get("content")
                    if text:
                        reply += text
                        emit("token", {"text": text})
                        if len(reply) > 600 and reply[-160:] in reply[:-160]:
                            break  # small models can loop on the same sentence: stop instead of repeating
        except urllib.error.HTTPError as e:
            raise AgentError(f"Ollama error {e.code}: {e.read().decode('utf-8', 'replace')[:300]}")
        except urllib.error.URLError as e:
            raise AgentError(f"Cannot reach Ollama at {o['url']}: {e.reason}. Start it with `ollama serve`.")
        return used or (len(json.dumps(out)) + len(reply)) // 4

    if provider == "anthropic":
        task = type("ChatTask", (), {"stopped": stopped, "req": req, "tokens": 0})()
        last = msgs[-1]
        history = [{"role": m["role"], "content": m.get("content") or ""} for m in msgs[:-1] if m.get("content")]
        p = AnthropicProvider(model, system, [], history, last.get("content") or "", last.get("images") or [], task)
        p.tools = []
        p.step(lambda t: emit("token", {"text": t}))
        return task.tokens

    if provider == "openai":
        task = type("ChatTask", (), {"stopped": stopped, "req": req, "tokens": 0})()
        last = msgs[-1]
        history = [{"role": m["role"], "content": m.get("content") or ""} for m in msgs[:-1]]
        p = OpenAIProvider(model, system, [], history, last.get("content") or "", last.get("images") or [], task)
        p.tools = None
        p.step(lambda t: emit("token", {"text": t}))
        return task.tokens
    raise AgentError(f"Unknown model '{req.get('model')}'.")


# ============================================================== pr / apply ==

def workdir_info(task_id, attempt, owner=None):
    with STATE_LOCK:
        info = read_state()["workdirs"].get(f"{task_id}:{int(attempt or 0)}")
    if info and owner is not None and info.get("owner") != owner:
        info = None  # someone else's task: behave as if it does not exist
    if not info or not Path(info["workdir"]).exists():
        raise AgentError("This task has no workspace on the server (was it run in demo mode?).")
    if not info.get("git"):
        raise AgentError("This project is not a git repository.")
    return info


def create_pr(data, owner=None):
    info = workdir_info(data.get("task"), data.get("attempt"), owner)
    wd, title = info["workdir"], (data.get("title") or "Changes from Mbunie AI")[:120]
    branch = info["branch"]
    if info["mode"] == "local":
        branch = f"bajuun/{data.get('task')}"
        if git(wd, "rev-parse", "--verify", branch)[0] != 0:
            git(wd, "checkout", "-b", branch)
        else:
            git(wd, "checkout", branch)
    git(wd, "add", "-A")
    code, out = git(wd, "commit", "-m", title, "-m", "Created with Mbunie AI")
    if code != 0 and "nothing to commit" not in out:
        raise AgentError(f"git commit failed: {out}")
    sha = git(wd, "rev-parse", "--short", "HEAD")[1]
    has_remote = git(wd, "remote", "get-url", "origin")[0] == 0
    gh = subprocess.run(["which", "gh"], capture_output=True).returncode == 0
    if not (has_remote and gh):
        why = "no 'origin' remote" if not has_remote else "GitHub CLI (gh) is not installed"
        return {"local": True, "branch": branch, "commit": sha,
                "message": f"Committed {sha} on branch {branch}. A pull request needs GitHub: {why}."}
    code, out = git(wd, "push", "-u", "origin", branch)
    if code != 0:
        raise AgentError(f"git push failed: {out}")
    base = git(info["project"], "rev-parse", "--abbrev-ref", "HEAD")[1]
    cmd = ["gh", "pr", "create", "--title", title, "--body", "Created with Mbunie AI.", "--head", branch, "--base", base]
    if data.get("draft"):
        cmd.append("--draft")
    p = subprocess.run(cmd, cwd=wd, capture_output=True, text=True)
    if p.returncode != 0:
        raise AgentError(f"gh pr create failed: {p.stderr.strip()}")
    url = p.stdout.strip().splitlines()[-1]
    num = re.search(r"/pull/(\d+)", url)
    return {"url": url, "number": int(num.group(1)) if num else None, "branch": branch}


def apply_to_project(data, owner=None):
    info = workdir_info(data.get("task"), data.get("attempt"), owner)
    if info["mode"] != "worktree":
        return {"ok": True, "message": "This task already worked directly in the project."}
    wd = info["workdir"]
    git(wd, "add", "-A")
    patch = run_cmd(["git", "diff", "--cached", "--binary", info["base"]], wd).stdout
    if not patch.strip():
        return {"ok": True, "message": "Nothing to apply."}
    p = run_cmd(["git", "apply", "--3way", "--whitespace=nowarn", "-"], info["project"], input=patch)
    if p.returncode != 0:
        raise AgentError(f"Could not apply the changes cleanly: {p.stderr.strip()[:400]}")
    return {"ok": True, "message": f"Applied to {info['project']}."}


def project_branches(p):
    local = git(p, "branch", "--format=%(refname:short)")[1].splitlines()
    remote = git(p, "for-each-ref", "--format=%(refname:lstrip=3)", "refs/remotes/origin")[1].splitlines()
    return [b for b in dict.fromkeys(local + remote) if b and b != "HEAD" and not b.startswith("bajuun/")] or ["main"]


def new_project_path(owner, name):
    name = safe_name(name or "project")
    if owner is None and name == "users":
        name = "users-project"
    dest = user_root(owner) / name
    if dest.exists():
        raise AgentError(f"A project named '{name}' already exists. Choose another name.")
    return dest


def project_reply(dest):
    return {"project": {"name": dest.name, "path": str(dest), "branches": project_branches(dest), "git": is_git_repo(dest)}}


def clone_project(data, owner):
    """git clone a repository into the person's projects (members: public https URLs only, inside the sandbox)."""
    url = (data.get("url") or "").strip()
    if not url:
        raise AgentError("Enter the repository URL.")
    if owner is not None:
        if not url.startswith("https://"):
            raise AgentError("Use an https:// repository URL, for example https://github.com/user/repo.git")
        if is_private_url(url):
            raise AgentError("Repositories on this computer or the local network cannot be cloned.")
    name = data.get("name") or re.sub(r"\.git$", "", url.rstrip("/").split("/")[-1].split(":")[-1])
    dest = new_project_path(owner, name)
    dest.parent.mkdir(parents=True, exist_ok=True)
    sandboxed(owner, net=True)
    cmd = ["git", "-c", "protocol.ext.allow=never", "clone", "--no-recurse-submodules"]
    if owner is not None:
        cmd[1:1] = ["-c", "protocol.file.allow=never"]
    if (data.get("branch") or "").strip():
        cmd += ["--branch", data["branch"].strip()]
    try:
        p = run_cmd(cmd + ["--", url, str(dest)], dest.parent, timeout=CFG.get("clone_timeout", 600))
    except subprocess.TimeoutExpired:
        shutil.rmtree(dest, ignore_errors=True)
        raise AgentError("Cloning took too long and was stopped.")
    finally:
        sandboxed(owner)
    if p.returncode != 0:
        shutil.rmtree(dest, ignore_errors=True)
        msg = (p.stderr or p.stdout).strip().splitlines()
        raise AgentError("git clone failed: " + (msg[-1] if msg else "unknown error"))
    return project_reply(dest)


def extract_upload(zip_path, dest):
    """Unpack an uploaded .zip safely: no absolute paths, no '..', no symlinks, bounded size."""
    limit_files, limit_bytes = 30000, CFG.get("max_unpacked_mb", 2048) * 1024 * 1024
    with zipfile.ZipFile(zip_path) as z:
        infos = [i for i in z.infolist() if not i.is_dir()]
        if not infos:
            raise AgentError("The upload is empty.")
        if len(infos) > limit_files or sum(i.file_size for i in infos) > limit_bytes:
            raise AgentError("The project is too big to upload.")
        safe = [i.filename for i in infos if not i.filename.startswith("/") and ".." not in i.filename.split("/")]
        tops = {n.split("/", 1)[0] for n in safe}
        strip = next(iter(tops)) + "/" if len(tops) == 1 and all("/" in n for n in safe) else ""
        root = dest.resolve()
        for i in infos:
            if (i.external_attr >> 16) & 0o170000 == 0o120000:
                continue  # symlink
            rel = i.filename[len(strip):] if strip and i.filename.startswith(strip) else i.filename
            target = (root / rel).resolve()
            if not rel or not target.is_relative_to(root):
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with z.open(i) as src, open(target, "wb") as out:
                shutil.copyfileobj(src, out)


def list_projects(owner=None):
    out = []
    root = user_root(owner)
    if root.exists():
        for p in sorted(root.iterdir()):
            if not p.is_dir() or p.name.startswith(".") or (owner is None and p.name == "users"):
                continue
            branches = []
            if is_git_repo(p):
                branches = project_branches(p)
            out.append({"name": p.name, "path": str(p), "branches": branches or ["main"], "git": is_git_repo(p)})
    return out


# =================================================================== server ==

# ================================================================ accounts ==
# Everyone signs in. Superadmins (config "superadmins", up to 5 emails) never spend tokens and can use
# everything; other users spend tokens and, unless "code_access" is "all", only get Chat.

from auth import Auth, AuthError  # noqa: E402
from mailer import PASSWORD_FILE as SMTP_PASSWORD_FILE, Mailer  # noqa: E402

PRIVATE_DIRS = ("/server", "/models", "/scripts", "/modelfiles")
SESSION_COOKIE = "mbunie_session"
PUBLIC_API = ("/api/health", "/api/auth/login", "/api/auth/register", "/api/auth/me", "/api/auth/config",
              "/api/auth/verify", "/api/auth/resend", "/api/auth/forgot", "/api/auth/reset")
MAILER = Mailer(CFG.get("smtp"))
CODE_API = ("/api/run", "/api/approve", "/api/pr", "/api/apply", "/api/projects", "/api/projects/clone", "/api/projects/upload")
AUTH = None  # created in main()


def make_auth():
    return Auth(Path(os.environ.get("MBUNIE_DB") or HERE / "data" / "users.db"),
                [e for e in os.environ.get("MBUNIE_SUPERADMINS", "").split(",") if e] or CFG.get("superadmins") or [],
                CFG.get("signup_tokens", 20000), MAILER, CFG.get("plans"), CFG.get("limits"))


def lan_addresses():
    """Private IPv4 addresses of this computer (Wi-Fi/Ethernet), skipping docker and VPN bridges."""
    found = []
    try:  # the address the default route uses; no packet is sent
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sk:
            sk.connect(("10.255.255.255", 1))
            found.append(sk.getsockname()[0])
    except OSError:
        pass
    try:
        out = subprocess.run(["hostname", "-I"], capture_output=True, text=True).stdout.split()
    except OSError:
        out = []
    for ip in out:
        try:
            a = ipaddress.ip_address(ip)
        except ValueError:
            continue
        if a.version == 4 and a.is_private and not ip.startswith(("172.17.", "172.18.", "172.19.", "10.0.3.")):
            found.append(ip)
    return list(dict.fromkeys(found))


def local_host_names():
    names = {"localhost", "127.0.0.1", "[::1]", socket.gethostname().lower()}
    names.update(lan_addresses())
    return names


class Handler(SimpleHTTPRequestHandler):
    server_version = "MbunieAI/1.0"

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(UI_DIR), **kw)

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/") and not self.path.startswith("/api/health"):
            sys.stderr.write("%s %s\n" % (time.strftime("%H:%M:%S"), fmt % args))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    # ------------------------------------------------------------ security --
    def clean_path(self):
        p = posixpath.normpath(urllib.parse.unquote(urllib.parse.urlsplit(self.path).path))
        return "/" + p.lstrip("/")

    def is_private_file(self, path):
        return any(path == d or path.startswith(d + "/") for d in PRIVATE_DIRS) or "/." in path

    def is_loopback(self):
        try:
            a = ipaddress.ip_address(self.client_address[0])
            return a.is_loopback or (a.version == 6 and a.ipv4_mapped is not None and a.ipv4_mapped.is_loopback)
        except ValueError:
            return False

    def host_ok(self):
        """Blocks DNS-rebinding: the Host header must be this computer's own name or address."""
        host = (self.headers.get("Host") or "").lower()
        name = host.rsplit(":", 1)[0] if not host.startswith("[") else host.split("]")[0] + "]"
        return name in self.server.allowed_hosts

    def same_origin(self):
        """Blocks other websites from sending requests (CSRF): a browser always sends Origin on cross-site POSTs."""
        origin = self.headers.get("Origin")
        if not origin:
            return True
        return urllib.parse.urlsplit(origin).netloc.lower() == (self.headers.get("Host") or "").lower()

    def session_token(self):
        cookie = SimpleCookie(self.headers.get("Cookie") or "")
        return cookie[SESSION_COOKIE].value if SESSION_COOKIE in cookie else ""

    def owner(self):
        """None for superadmins (full access); otherwise the user id that scopes projects and sandboxes commands."""
        return None if AUTH.is_superadmin(self.user) else self.user["id"]

    def can_code(self):
        return AUTH.is_superadmin(self.user) or CFG.get("code_access") == "all"

    def guard(self):
        """Returns True when the request was refused and a response has already been sent."""
        self.user = None
        SANDBOX.paths = None  # set per request by sandboxed()
        if not self.host_ok():
            self.send_json({"error": "unknown host"}, 403)
            return True
        path = self.clean_path()
        if self.is_private_file(path):
            self.send_json({"error": "not found"}, 404)
            return True
        if self.command == "POST":
            if not self.same_origin():
                self.send_json({"error": "cross-site request refused"}, 403)
                return True
            ctype = self.headers.get("Content-Type") or ""
            if not (ctype.startswith("application/json") or (path == "/api/projects/upload" and ctype == "application/zip")):
                self.send_json({"error": "Content-Type must be application/json"}, 415)
                return True
        if not path.startswith("/api/"):
            return False  # the page itself is public; it shows the sign-in screen
        self.user = AUTH.user_for_session(self.session_token())
        if path in PUBLIC_API:
            return False
        if not self.user:
            self.send_json({"error": "Please sign in.", "auth": True}, 401)
            return True
        if path in CODE_API and not self.can_code():
            self.send_json({"error": "Code is only available to administrators."}, 403)
            return True
        if path.startswith("/api/admin/") and not AUTH.is_superadmin(self.user):
            self.send_json({"error": "Administrators only."}, 403)
            return True
        return False

    def me(self):
        u = dict(self.user)
        return {"user": u, "usage": AUTH.usage(self.user), "can_code": self.can_code()}

    def send_json(self, data, code=200, headers=None):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.guard():
            return
        if self.path == "/api/health":
            return self.send_json({"ok": True, "server": "mbunie-ai"})
        if self.path == "/api/auth/config":
            return self.send_json({"email_enabled": AUTH.email_enabled, "support_email": CFG.get("support_email"),
                                   "free_plan": next((p for p in CFG.get("plans") or [] if p.get("id") == "free"), None)})
        if self.path == "/api/plans":
            return self.send_json({"plans": CFG.get("plans") or [], "support_email": CFG.get("support_email"),
                                   "email_enabled": AUTH.email_enabled})
        if self.path == "/api/auth/me":
            if not self.user:
                return self.send_json({"error": "Please sign in.", "auth": True}, 401)
            return self.send_json(self.me())
        if self.clean_path() == "/api/admin/knowledge":
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get("q", [""])[0]
            return self.send_json({"docs": KB.list(q), "stats": KB.stats(), "auto_learn": CFG.get("auto_learn", True),
                                   "brave": bool(CFG.get("brave_api_key"))})
        if self.path == "/api/admin/users":
            return self.send_json({"users": AUTH.list_users(), "stats": AUTH.stats()})
        if self.path == "/api/models":
            return self.send_json({"models": list_models(), "default": CFG["default_model"],
                                   "chat_default": CFG.get("default_chat_model") or CFG["default_model"]})
        if self.path == "/api/about":
            return self.send_json(about_info())
        if self.path == "/api/projects":
            sandboxed(self.owner())
            return self.send_json({"projects": list_projects(self.owner()), "projects_dir": str(user_root(self.owner()))})
        return super().do_GET()

    def do_POST(self):
        if self.guard():
            return
        if self.clean_path() == "/api/projects/upload":
            return self.upload_project()
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        except ValueError:
            return self.send_json({"error": "invalid JSON"}, 400)
        try:
            if self.path.startswith(("/api/auth/", "/api/admin/")) or self.path == "/api/upgrade":
                return self.account_route(data)
        except AuthError as e:
            return self.send_json({"error": str(e), **e.extra}, e.status)
        if self.path in ("/api/run", "/api/chat"):
            try:
                AUTH.require_tokens(self.user)
            except AuthError as e:
                return self.send_json({"error": str(e), **e.extra}, e.status)
        if self.path == "/api/run":
            return self.run_task(data)
        if self.path == "/api/chat":
            return self.run_chat(data)
        if self.path == "/api/approve":
            slot = APPROVALS.get(data.get("id"))
            if not slot or (self.owner() is not None and slot[2] != self.owner()):
                return self.send_json({"ok": False}, 404)
            slot[1] = bool(data.get("allow"))
            slot[0].set()
            return self.send_json({"ok": True})
        try:
            sandboxed(self.owner())
            if self.path == "/api/pr":
                return self.send_json(create_pr(data, self.owner()))
            if self.path == "/api/apply":
                return self.send_json(apply_to_project(data, self.owner()))
            if self.path == "/api/projects/clone":
                return self.send_json(clone_project(data, self.owner()))
        except AgentError as e:
            return self.send_json({"error": str(e)}, 400)
        self.send_json({"error": "not found"}, 404)

    def account_route(self, data):
        ip = self.client_address[0]
        agent = self.headers.get("User-Agent")
        if self.path == "/api/auth/register":
            if AUTH.register(data.get("email"), data.get("name"), data.get("password")):
                return self.send_json({"verify": True, "email": (data.get("email") or "").strip().lower()})
            return self.start_session(data.get("email"), data.get("password"), ip)
        if self.path == "/api/auth/verify":
            return self.session_reply(*AUTH.verify_email(data.get("email"), data.get("code"), agent))
        if self.path == "/api/auth/resend":
            AUTH.send_code(data.get("email"), "reset" if data.get("purpose") == "reset" else "verify")
            return self.send_json({"ok": True})
        if self.path == "/api/auth/forgot":
            AUTH.request_reset(data.get("email"))
            return self.send_json({"ok": True})
        if self.path == "/api/auth/reset":
            return self.session_reply(*AUTH.reset_with_code(data.get("email"), data.get("code"), data.get("password"), agent))
        if self.path == "/api/auth/login":
            return self.start_session(data.get("email"), data.get("password"), ip)
        if not self.user:
            return self.send_json({"error": "Please sign in.", "auth": True}, 401)
        if self.path == "/api/auth/logout":
            AUTH.logout(self.session_token())
            return self.send_json({"ok": True}, headers={"Set-Cookie": f"{SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict"})
        if self.path == "/api/auth/password":
            AUTH.change_password(self.user, data.get("current"), data.get("new"))
            return self.send_json({"ok": True})
        if self.path == "/api/auth/profile":
            AUTH.update_user(self.user, self.user["id"], name=data.get("name"))
            self.user = AUTH.user_for_session(self.session_token())
            return self.send_json(self.me())
        if self.path == "/api/upgrade":
            return self.send_json(self.request_upgrade(data))
        if self.path == "/api/admin/user":
            u = AUTH.update_user(self.user, data.get("id"), disabled=data.get("disabled"), name=data.get("name"),
                                 plan=data.get("plan"), five_hour_limit=data.get("five_hour_limit"),
                                 weekly_limit=data.get("weekly_limit"), reset_usage=bool(data.get("reset_usage")))
            return self.send_json({"user": u})
        if self.path == "/api/admin/knowledge/learn":
            try:
                if (data.get("url") or "").strip():
                    return self.send_json({"learned": [KB.learn_url(data["url"].strip(), self.user["email"])]})
                if (data.get("site") or "").strip():
                    pages = max(1, min(int(data.get("pages") or 60), 300))
                    return self.send_json({"learned": KB.crawl_site(data["site"].strip(), self.user["email"],
                                                                     (data.get("name") or "").strip()[:80], pages)})
                if (data.get("text") or "").strip():
                    text, title = data["text"].strip(), (data.get("title") or "").strip()[:200] or "Note"
                    if len(text) < 20:
                        raise ValueError("write at least a sentence or two")
                    n = KB.add(f"note:{uuid.uuid4().hex[:12]}", title, text[:500_000], "note", self.user["email"])
                    return self.send_json({"learned": [{"title": title, "url": "", "passages": n}]})
                if (data.get("topic") or "").strip():
                    return self.send_json({"learned": KB.learn_topic(data["topic"].strip()[:200], self.user["email"],
                                                                      CFG.get("brave_api_key"))})
            except (ValueError, OSError) as e:
                raise AuthError(f"Could not learn that: {e}", 400)
            raise AuthError("Give a link or a topic to learn.", 400)
        if self.path == "/api/admin/knowledge/delete":
            KB.delete(data.get("id"))
            return self.send_json({"ok": True})
        if self.path == "/api/admin/reset-password":
            return self.send_json({"password": AUTH.reset_password(data.get("id"))})
        if self.path == "/api/admin/delete":
            AUTH.delete_user(data.get("id"))
            return self.send_json({"ok": True})
        return self.send_json({"error": "not found"}, 404)

    def request_upgrade(self, data):
        plan = str(data.get("plan") or "")[:60]
        to = CFG.get("support_email")
        if not (AUTH.email_enabled and to):
            raise AuthError("Upgrade requests by email are not set up yet.", 503)
        u = self.user
        note = str(data.get("note") or "")[:1000]
        MAILER.send(to, f"Upgrade request: {plan} ({u['email']})",
                    f"{u['name']} <{u['email']}> asked to upgrade to the {plan} plan.\n"
                    f"Current plan: {AUTH.usage(u).get('plan')}.\n\nNote:\n{note or '(none)'}\n\n"
                    "Add tokens in Mbunie AI → Admin.")
        return {"ok": True, "message": f"Your request was sent to {to}. We will contact you soon."}

    def session_reply(self, token, user):
        self.user = user
        cookie = f"{SESSION_COOKIE}={token}; Max-Age={30 * 86400}; Path=/; HttpOnly; SameSite=Strict"
        return self.send_json(self.me(), headers={"Set-Cookie": cookie})

    def start_session(self, email, password, ip):
        token, user = AUTH.login(email, password, ip, self.headers.get("User-Agent"))
        self.user = user
        cookie = f"{SESSION_COOKIE}={token}; Max-Age={30 * 86400}; Path=/; HttpOnly; SameSite=Strict"
        return self.send_json(self.me(), headers={"Set-Cookie": cookie})

    def finish_usage(self, emit, tokens, kind, model, started=None):
        emit("usage", {"tokens": tokens, "usage": AUTH.charge(self.user, tokens, kind, model, started)})

    def upload_project(self):
        owner = self.owner()
        q = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        length = int(self.headers.get("Content-Length") or 0)
        limit = CFG.get("max_upload_mb", 300) * 1024 * 1024
        if length <= 0:
            return self.send_json({"error": "Nothing was uploaded."}, 400)
        if length > limit:
            return self.send_json({"error": f"The upload is larger than {CFG.get('max_upload_mb', 300)} MB."}, 413)
        tmp = None
        try:
            dest = new_project_path(owner, q.get("name", ["project"])[0])
            dest.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=dest.parent, suffix=".zip", delete=False) as f:
                tmp = Path(f.name)
                left = length
                while left > 0:
                    chunk = self.rfile.read(min(1 << 20, left))
                    if not chunk:
                        break
                    f.write(chunk)
                    left -= len(chunk)
            dest.mkdir()
            try:
                extract_upload(tmp, dest)
            except (zipfile.BadZipFile, AgentError) as e:
                shutil.rmtree(dest, ignore_errors=True)
                raise AgentError(str(e) if isinstance(e, AgentError) else "That file is not a valid .zip archive.")
            sandboxed(owner)
            if not is_git_repo(dest):
                git(dest, "init", "-b", "main")
                git(dest, "add", "-A")
                git(dest, "commit", "-m", "Imported project (Mbunie AI)")
            return self.send_json(project_reply(dest))
        except AgentError as e:
            return self.send_json({"error": str(e)}, 400)
        finally:
            if tmp and tmp.exists():
                tmp.unlink()

    def open_stream(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        lock, stopped = threading.Lock(), threading.Event()

        def emit(kind, payload):
            line = f"event: {kind}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n".encode()
            with lock:
                try:
                    self.wfile.write(line)
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    stopped.set()  # the browser pressed Stop or closed the page
        return emit, stopped

    def run_chat(self, req):
        started = time.time()
        emit, stopped = self.open_stream()
        try:
            used = chat_stream(req, emit, stopped) or 0
            self.finish_usage(emit, used, "chat", req.get("model"), started)
            emit("done", {})
        except AgentError as e:
            emit("error", {"text": str(e)})
        except Exception as e:  # never leave the browser with a hanging stream
            emit("error", {"text": f"{type(e).__name__}: {e}"})

    def run_task(self, req):
        if not req.get("task") or not (req.get("prompt") or req.get("images")):
            return self.send_json({"error": "task and prompt are required"}, 400)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        lock = threading.Lock()
        task = None

        def emit(kind, payload):
            line = f"event: {kind}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n".encode()
            with lock:
                try:
                    self.wfile.write(line)
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    if task:
                        task.stopped.set()  # the browser pressed Stop or closed the page
        task = Task(req, emit)
        task.started = time.time()
        task.owner = self.owner()
        sandboxed(task.owner)
        try:
            run_agent(task)
            if task.info and task.changed:
                for d in collect_diffs(task.info, task.snapshots):
                    emit("diff", d)
            self.finish_usage(emit, task.tokens, "code", req.get("model"), task.started)
            task.tokens = 0
            emit("done", {})
        except AgentError as e:
            emit("error", {"text": str(e)})
        except Exception as e:  # never leave the browser with a hanging stream
            emit("error", {"text": f"{type(e).__name__}: {e}"})
        finally:
            if task.tokens:  # failed or stopped part-way: the model still did that work
                AUTH.charge(self.user, task.tokens, "code", req.get("model"), task.started)
            if task.proc and task.proc.poll() is None:
                try:
                    os.killpg(task.proc.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass


def set_password_cli(email):
    import getpass
    pw = getpass.getpass(f"New password for {email}: ")
    if pw != getpass.getpass("Repeat the password: "):
        sys.exit("The passwords do not match.")
    try:
        u = AUTH.set_password(email, pw)
    except AuthError as e:
        sys.exit(str(e))
    print(f"Password set for {u['email']} ({u['role']}). Sign in at http://127.0.0.1:{CFG['port']}")


def main():
    global AUTH
    ap = argparse.ArgumentParser(description="Mbunie AI server")
    ap.add_argument("--host", default=CFG["host"])
    ap.add_argument("--port", type=int, default=CFG["port"])
    ap.add_argument("--lan", action="store_true", default=CFG.get("lan", False),
                    help="let phones and computers on the same network use Mbunie AI")
    ap.add_argument("--set-password", metavar="EMAIL", help="create an account or set its password (use for superadmins)")
    ap.add_argument("--set-smtp-password", action="store_true", help="store the SMTP (email) password for sending codes")
    ap.add_argument("--test-email", metavar="TO", help="send a test email to check the SMTP settings")
    ap.add_argument("--set-api-key", choices=["anthropic", "openai"],
                    help="store the API key for Claude (anthropic) or ChatGPT (openai)")
    a = ap.parse_args()
    AUTH = make_auth()
    global KB
    import knowledge
    KB = knowledge.Knowledge(Path(os.environ.get("MBUNIE_KB") or HERE / "data" / "knowledge.db"))
    if a.set_password:
        return set_password_cli(a.set_password)
    if a.set_smtp_password:
        import getpass
        pw = getpass.getpass(f"SMTP password for {CFG['smtp'].get('user')}: ")
        SMTP_PASSWORD_FILE.write_text(pw + "\n")
        os.chmod(SMTP_PASSWORD_FILE, 0o600)
        return print(f"Saved to {SMTP_PASSWORD_FILE} (only you can read it). Test it: python3 server/mbunie_server.py --test-email you@example.com")
    if a.set_api_key:
        import getpass
        label = {"anthropic": "Anthropic (Claude)", "openai": "OpenAI (ChatGPT)"}[a.set_api_key]
        key = getpass.getpass(f"{label} API key (input is hidden): ").strip()
        path = KEY_FILES[a.set_api_key]
        if not key:
            path.unlink(missing_ok=True)
            return print(f"Removed {path}.")
        path.touch(mode=0o600, exist_ok=True)
        os.chmod(path, 0o600)
        path.write_text(key + "\n")
        return print(f"Saved to {path} (only you can read it). Restart the server to see the {label} models.")
    if a.test_email:
        from mailer import MailError
        try:
            MAILER.send(a.test_email, "Mbunie AI test email", "Email from Mbunie AI is working.")
        except MailError as e:
            sys.exit(str(e))
        return print(f"Test email sent to {a.test_email}.")
    host = "0.0.0.0" if a.lan else a.host
    PROJECTS.mkdir(parents=True, exist_ok=True)
    try:
        server = ThreadingHTTPServer((host, a.port), Handler)
    except OSError as e:
        if e.errno == 98:
            sys.exit(f"Port {a.port} is already in use: Mbunie AI (or another program) is already running.\n"
                     f"Stop it first, or use another port: python3 server/mbunie_server.py --port {a.port + 1}")
        raise
    server.daemon_threads = True
    # public_hosts: public IPs or domains people use to open Mbunie AI (e.g. on a VPS).
    server.allowed_hosts = {f"{n}" for n in local_host_names()} | {h.lower() for h in CFG.get("public_hosts", [])}
    models = list_models()
    print(f"Mbunie AI is running: http://127.0.0.1:{a.port}", flush=True)
    if not (UI_DIR / "index.html").is_file():
        print("The web page is not built yet. Run:  cd frontend && npm install && npm run build", flush=True)
    if host not in ("127.0.0.1", "localhost", "::1"):
        for ip in lan_addresses():
            print(f"On your network:      http://{ip}:{a.port}", flush=True)
    print(f"Email codes: {'on (' + CFG['smtp'].get('user') + ')' if AUTH.email_enabled else 'off (run --set-smtp-password)'}", flush=True)
    missing = [e for e in AUTH.superadmins if not AUTH._user(email=e)]
    for e in missing if not AUTH.email_enabled else []:
        print(f"Superadmin {e} has no password yet. Set it with:\n  python3 server/mbunie_server.py --set-password {e}",
              flush=True)
    print(f"Projects folder: {PROJECTS}", flush=True)
    print(f"Models available: {', '.join(m['id'] for m in models) or 'none (start Ollama or add an API key)'}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()


if __name__ == "__main__":
    main()
