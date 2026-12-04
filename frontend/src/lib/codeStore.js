/* Code tasks, environments and automations, and the agent runs that fill them.
 * The data is mutated in place; components re-render through subscribe/getVersion. */
import API from "./api";
import { withFiles } from "./attachments";
import { uid } from "./format";
import { read, recordUsage, write } from "./storage";
import { buildPatch, lastTurn, nextRun, selected, versionDiffs } from "./tasks";

// An environment with an empty repo becomes a new project folder on the server (projects/<name>).
const DEFAULT_ENVS = [{ id: "env-1", name: "my-first-app", repo: "", branches: ["main"], setup: "", internet: false, agents: "" }];

/** `ctx` is a ref to the latest { settings, toast, setUsage }. */
export function createCodeStore(keys, ctx) {
  const data = {
    tasks: read(keys.tasks, []),
    envs: read(keys.envs, DEFAULT_ENVS),
    autos: read(keys.autos, []),
  };
  if (!data.envs.length) data.envs = [...DEFAULT_ENVS];

  // A reload kills any run that was in progress.
  for (const t of data.tasks) for (const v of t.versions) for (const turn of v.turns) {
    if (turn.status === "running") Object.assign(turn, { status: "stopped", error: "Interrupted (page reloaded)" });
    for (const a of turn.approvals || []) if (a.state === "pending") a.state = "denied";
  }

  const running = new Map(); // "taskId:version" -> cancel()
  const approvals = new Map(); // approval id -> resolve(allowed)
  const listeners = new Set();
  let version = 0;
  let paintTimer = null;
  let saveTimer = null;

  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = null;
    const ok = [write(keys.tasks, data.tasks), write(keys.envs, data.envs), write(keys.autos, data.autos)].every(Boolean);
    if (!ok) ctx.current.toast("Browser storage is full. Archive or delete old tasks.");
  };

  const publish = () => {
    clearTimeout(paintTimer);
    paintTimer = null;
    version++;
    listeners.forEach((fn) => fn());
    saveTimer ||= setTimeout(save, 300);
  };
  // Stream events can arrive hundreds of times a second: draw them in small batches.
  const publishSoon = () => { paintTimer ||= setTimeout(publish, 50); };

  const byId = (id) => data.tasks.find((t) => t.id === id);
  const envById = (id) => data.envs.find((e) => e.id === id) || data.envs[0];
  const isBusy = (task) => [...running.keys()].some((k) => k.startsWith(`${task.id}:`));

  function notify(title, body) {
    if (!ctx.current.settings.notify || !document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
    new Notification(title, { body });
  }

  function answer(id, allowed) {
    approvals.get(id)?.(allowed);
    approvals.delete(id);
  }

  function runTurn(task, vi, prompt, kind, images = [], files = []) {
    const v = task.versions[vi];
    const env = envById(task.envId);
    const { settings } = ctx.current;
    const integrations = { mcp: [], skills: [], ...read(keys.plugins, {}) };
    const history = v.turns.flatMap((t) => [{ role: "user", content: withFiles(t.prompt, t.files) }, { role: "assistant", content: t.text }]);
    const turn = { prompt, kind, images, files, steps: [], logs: [], diffs: [], approvals: [], text: "", status: "running", start: Date.now() };
    v.turns.push(turn);
    task.updated = Date.now();

    const key = `${task.id}:${vi}`;
    const finish = (status, error) => {
      if (!running.has(key)) return;
      running.delete(key);
      turn.status = status;
      if (error) turn.error = error;
      turn.end = task.updated = Date.now();
      for (const a of turn.approvals) if (a.state === "pending") answer(a.id, false);
      recordUsage(keys.usage, { at: turn.end, kind, ms: turn.end - turn.start, tokens: Math.round((turn.text.length + turn.logs.join("").length + prompt.length) / 4) });
      if (!isBusy(task)) {
        notify(status === "done" ? "Mbunie AI finished a task" : "Mbunie AI task needs attention", task.title);
        const next = task.queue.shift();
        if (next) runTurn(task, task.sel || 0, next.text, task.kind === "review" ? "ask" : next.kind, next.images, next.files);
      }
      publish();
    };

    running.set(key, () => {});
    const cancel = API.run({
      task: task.id, attempt: vi, prompt: withFiles(prompt, files), kind, model: task.model, effort: task.effort, branch: task.branch,
      location: task.location, permissions: task.permissions, web: task.web, goal: task.goal || null,
      images: images.map((im) => im.url),
      environment: { name: env.name, repo: env.repo, setup: env.setup, internet: env.internet, instructions: env.agents },
      instructions: settings.instructions, memory: settings.memory,
      mcp: integrations.mcp.filter((m) => m.enabled), skills: integrations.skills.filter((s) => s.enabled),
      history,
    }, {
      step: (e) => { turn.steps.push({ text: e.text }); publishSoon(); },
      note: (e) => { turn.steps.push({ text: e.text }); publishSoon(); },
      plan: (e) => { turn.plan = e.items; publishSoon(); },
      log: (e) => {
        turn.logs.push(e.text);
        const cmd = /^\$ (.+)/.exec(e.text);
        const step = turn.steps[turn.steps.length - 1];
        if (cmd && step && !step.cmd) step.cmd = cmd[1];
        publishSoon();
      },
      token: (e) => { turn.text += e.text; publishSoon(); },
      usage: (e) => ctx.current.setUsage(e.usage),
      retract: () => {
        // Keep real reasoning, drop tool calls the model typed out as JSON.
        const thought = turn.text.replace(/```[\s\S]*?(```|$)/g, "").replace(/\{[\s\S]*\}/g, "").trim();
        if (thought.length > 3) turn.steps.push({ text: thought.length > 400 ? `${thought.slice(0, 400)}…` : thought });
        turn.text = "";
        publishSoon();
      },
      diff: (e) => {
        const i = turn.diffs.findIndex((d) => d.path === e.path);
        if (i >= 0) turn.diffs[i] = e; else turn.diffs.push(e);
        publishSoon();
      },
      approval: (e) => new Promise((resolve) => {
        if (task.permissions === "auto" || task.permissions === "full") return resolve(true);
        if (task.permissions === "readonly") return resolve(false);
        const a = { id: e.id || uid(), action: e.action, detail: e.detail, state: "pending" };
        turn.approvals.push(a);
        approvals.set(a.id, (allowed) => { a.state = allowed ? "allowed" : "denied"; resolve(allowed); publish(); });
        notify("Mbunie AI needs your approval", task.title);
        publish();
      }),
      done: () => finish("done"),
      error: (e) => finish("error", e.text),
    });
    if (running.has(key)) running.set(key, cancel);
    publish();
  }

  function stop(task) {
    task.queue = [];
    for (const [key, cancel] of [...running]) {
      if (!key.startsWith(`${task.id}:`)) continue;
      running.delete(key);
      cancel();
      const turn = lastTurn(task.versions[+key.split(":")[1]]);
      Object.assign(turn, { status: "stopped", error: "Stopped by you", end: Date.now() });
      for (const a of turn.approvals) if (a.state === "pending") answer(a.id, false);
    }
    publish();
  }

  function start(prompt, kind, { extra = "", images = [], files = [], goal = "", automation = null, overrides = {} } = {}) {
    const settings = { ...ctx.current.settings, ...overrides };
    const env = envById(settings.envId);
    const attempts = kind === "code" ? settings.attempts : 1;
    const task = {
      id: uid(), title: (prompt || files[0]?.name || "Image task").split("\n")[0].slice(0, 80), kind,
      envId: env.id, branch: env.branches.includes(settings.branch) ? settings.branch : env.branches[0] || "main",
      model: ctx.current.model, effort: settings.effort, location: settings.location, permissions: settings.permissions,
      web: settings.web, goal, attempts, created: Date.now(), updated: Date.now(), archived: false, sel: 0, pr: null, queue: [],
      versions: Array.from({ length: attempts }, () => ({ turns: [], discarded: [] })),
      automation,
    };
    data.tasks.unshift(task);
    task.versions.forEach((_, vi) => runTurn(task, vi, [prompt, extra].filter(Boolean).join("\n\n"), kind, images, files));
    return task;
  }

  function runAutomation(auto) {
    auto.lastRun = Date.now();
    const env = envById(auto.envId);
    start(auto.prompt, auto.kind || "code", {
      extra: `Automation: ${auto.name}`, automation: auto.id, overrides: { envId: env.id, branch: env.branches[0], attempts: 1 },
    });
    ctx.current.toast(`Automation started: ${auto.name}`);
  }

  const upsert = (list, item) => {
    const i = data[list].findIndex((x) => x.id === item.id);
    if (i >= 0) data[list][i] = item; else data[list].push(item);
    publish();
  };

  return {
    data, byId, envById, isBusy, start, stop, runAutomation, publish,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    getVersion: () => version,
    anyRunning: () => running.size > 0,
    flush: () => { if (saveTimer) save(); },
    tick() {
      const now = Date.now();
      for (const a of data.autos) if (a.enabled && now >= nextRun(a, a.lastRun || a.created)) runAutomation(a);
    },

    /** Returns true when the message was queued behind the running turn. */
    follow(task, text, images, files) {
      const kind = task.kind === "review" ? "ask" : task.kind;
      if (isBusy(task)) { task.queue.push({ text, images, files, kind }); publish(); return true; }
      runTurn(task, task.sel || 0, text, kind, images, files);
      return false;
    },
    unqueue(task, i) { task.queue.splice(i, 1); publish(); },
    /** Replaces turn `i` and everything after it with a new run of `text`. */
    resend(task, i, text) {
      if (isBusy(task)) return;
      const [old] = selected(task).turns.splice(i);
      runTurn(task, task.sel || 0, text ?? old.prompt, old.kind, old.images, old.files);
    },
    approve(task, id, choice) {
      if (choice === "always") {
        task.permissions = "auto";
        for (const v of task.versions) for (const a of lastTurn(v)?.approvals || []) if (a.state === "pending") answer(a.id, true);
      }
      answer(id, choice !== "deny");
      publish();
    },
    select(task, i) { task.sel = i; publish(); },
    rename(task, title) { task.title = title.slice(0, 120); publish(); },
    setOpen(turn, open) { turn.open = open; publish(); },
    setPreview(task, url) { task.previewUrl = url; publish(); },
    setArchived(task, archived) { task.archived = archived; publish(); },
    discard(task, path) {
      const v = selected(task);
      const list = (v.discarded ||= []);
      const i = list.indexOf(path);
      if (i >= 0) list.splice(i, 1); else list.push(path);
      publish();
    },
    remove(task) {
      stop(task);
      data.tasks = data.tasks.filter((t) => t !== task);
      publish();
    },
    clear() {
      data.tasks.forEach(stop);
      data.tasks = [];
      publish();
    },
    fork(task, turnIndex) {
      const v = selected(task);
      const copy = {
        ...structuredClone(task), id: uid(), parent: task.id, created: Date.now(), updated: Date.now(),
        archived: false, sel: 0, pr: null, queue: [], attempts: 1,
        versions: [structuredClone({ turns: v.turns.slice(0, turnIndex + 1), discarded: v.discarded || [] })],
      };
      for (const turn of copy.versions[0].turns) if (turn.status === "running") turn.status = "stopped";
      data.tasks.unshift(copy);
      publish();
      return copy;
    },
    async createPR(task, draft) {
      const { toast } = ctx.current;
      const patch = buildPatch(versionDiffs(selected(task)));
      if (!patch) return;
      toast(draft ? "Creating draft PR…" : "Creating PR…");
      try {
        const r = await API.createPR({ task: task.id, attempt: task.sel || 0, title: task.title, branch: task.branch, draft, patch });
        task.pr = { number: r.number, url: r.url, demo: !!r.demo, draft, local: !!r.local, branch: r.branch };
        publish();
        toast(r.demo ? `Demo mode: PR #${r.number} was simulated, nothing was pushed` : r.local ? r.message : `PR #${r.number} created`);
      } catch (e) {
        toast(`Could not create PR: ${e.message}`);
      }
    },
    async apply(task) {
      try { ctx.current.toast((await API.applyChanges({ task: task.id, attempt: task.sel || 0 })).message); }
      catch (e) { ctx.current.toast(e.message); }
    },

    saveEnv: (env) => upsert("envs", env),
    removeEnv(id) {
      if (data.envs.length === 1) return false;
      data.envs = data.envs.filter((e) => e.id !== id);
      publish();
      return true;
    },
    /** Adds a server project as an environment, unless it is already there. */
    addProject(project) {
      let env = data.envs.find((e) => e.repo === project.path || (!e.repo && e.name === project.name));
      if (!env) {
        env = { id: `env-${uid()}`, name: project.name, repo: project.path, branches: project.branches?.length ? project.branches : ["main"], setup: "", internet: false, agents: "" };
        data.envs.push(env);
        publish();
      }
      return env;
    },
    saveAutomation: (auto) => upsert("autos", auto),
    removeAutomation(id) { data.autos = data.autos.filter((a) => a.id !== id); publish(); },
    toggleAutomation(auto, enabled) { auto.enabled = enabled; publish(); },
  };
}
