/* Copied from ../../api.js and exported as an ES module. */
/*
 * Mbunie AI: backend adapter.
 *
 * The UI only talks to the backend through this file. It runs in "demo" mode
 * (simulated agent) until you switch Settings → Agent connection to "HTTP" and
 * point it at your agent server.
 *
 * POST {endpoint}/run   JSON body:
 *   { task, attempt, prompt, kind: "ask"|"code"|"review", model, effort, branch,
 *     location: "local"|"worktree"|"cloud", permissions: "readonly"|"ask"|"auto"|"full",
 *     web, goal, images: [dataURL], instructions, memory: [string],
 *     environment: {name, repo, setup, internet, instructions}, mcp: [...], skills: [...],
 *     history: [{role, content}] }
 *
 * Response: Server-Sent Events, one of:
 *   event: step   data: {"text": "Reading src/app.js"}                 a new step in the work log
 *   event: log    data: {"text": "$ npm test\n3 passed"}               terminal output (Logs tab)
 *   event: token  data: {"text": "partial answer"}                     streamed final message (markdown)
 *   event: plan   data: {"items": [{"text": "Add the form",           the agent's plan / todo list; send it again
 *                          "status": "pending|in_progress|done"}]}   whenever an item changes status
 *   event: retract data: {}                                         the text streamed since the last tool call
 *                                                                     was thinking aloud: move it into the work log
 *   event: note   data: {"text": "..."}                              an informational line in the work log
 *   event: diff   data: {"path": "src/a.js", "status": "A|M|D",        a changed file (unified diff body)
 *                        "patch": "@@ -1,3 +1,4 @@\n line\n+new"}
 *   event: approval data: {"id": "a1", "action": "run a command",   asks the user; the answer is sent to
 *                          "detail": "npm test"}                     POST {endpoint}/approve {task, attempt, id, allow}
 *   event: done   data: {}
 *   event: error  data: {"text": "what went wrong"}
 *
 * POST {endpoint}/pr    JSON body: { task, attempt, title, branch, draft, patch } → { url, number } or
 *                                   { local: true, branch, commit, message } when there is no GitHub remote
 * POST {endpoint}/apply JSON body: { task, attempt }  → copies a worktree's changes into the project
 * POST {endpoint}/chat  JSON body: { model, messages: [{role, content, images}], instructions, memory }
 *                       → SSE `token` events, then `done` (or `error`). Plain chat: no tools, no project.
 * GET  {endpoint}/models   → { models: [{id, name, provider}], default }
 * GET  {endpoint}/projects → { projects: [{name, path, branches, git}] }
 * GET  {endpoint}/health                                          → 200 when the agent is up
 */
const BajuunAPI = (() => {
  const conf = { mode: "demo", endpoint: "http://127.0.0.1:8765/api" };

  // Demo models; in HTTP mode the list is replaced by the server's real models (GET /models).
  const DEMO_MODELS = [
    { id: "bajuun-1", name: "Bajuun 1.0" },
    { id: "bajuun-1-mini", name: "Bajuun 1.0 mini" },
  ];
  const MODELS = [...DEMO_MODELS];

  const configure = (c) => Object.assign(conf, c);
  const base = () => conf.endpoint.replace(/\/+$/, "");

  function run(request, handlers) {
    return conf.mode === "http" ? stream("/run", request, handlers) : runDemo(request, handlers);
  }

  /** Plain chat (no tools, no project). request = {model, messages: [{role, content, images}], instructions, memory} */
  function chat(request, handlers) {
    return conf.mode === "http" ? stream("/chat", request, handlers) : chatDemo(request, handlers);
  }

  async function ping() {
    if (conf.mode !== "http") return { ok: true, text: "Demo mode is always available" };
    try {
      const r = await fetch(base() + "/health", { signal: AbortSignal.timeout(4000) });
      return { ok: r.ok, text: r.ok ? "Connected" : `Server answered ${r.status}` };
    } catch (e) {
      return { ok: false, text: e.message };
    }
  }

  async function createPR(body) {
    if (conf.mode !== "http") {
      await sleep(900);
      return { demo: true, number: Math.floor(100 + Math.random() * 900), url: null };
    }
    const r = await fetch(base() + "/pr", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Server answered ${r.status}`);
    return r.json();
  }

  async function getJSON(path) {
    const r = await fetch(base() + path, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`Server answered ${r.status}`);
    return r.json();
  }
  const loadModels = () => getJSON("/models");
  const loadProjects = () => getJSON("/projects").then((j) => j.projects || []);
  const loadAbout = () => getJSON("/about");

  async function applyChanges(body) {
    const r = await fetch(base() + "/apply", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Server answered ${r.status}`);
    return j;
  }

  // ------------------------------------------------------------- HTTP / SSE --
  function stream(path, request, h) {
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(base() + path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          if (res.status === 401 && j.auth) location.reload();  // session ended: show the sign-in screen
          throw new Error(j.error || `Server answered ${res.status}`);
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "", finished = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const raw = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const ev = /^event: (.*)$/m.exec(raw)?.[1] || "message";
            const data = /^data: (.*)$/m.exec(raw)?.[1];
            if (ev === "done" || ev === "error") finished = true;
            if (ev === "approval" && data) {
              const a = JSON.parse(data);
              Promise.resolve(h.approval ? h.approval(a) : false).then((allow) => fetch(base() + "/approve", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ task: request.task, attempt: request.attempt, id: a.id, allow }),
              }).catch(() => {}));
            } else if (data && h[ev]) h[ev](JSON.parse(data));
          }
        }
        if (!finished) h.done?.({});
      } catch (e) {
        if (e.name !== "AbortError") h.error?.({ text: e.message });
      }
    })();
    return () => ctrl.abort();
  }

  // ------------------------------------------------------------------- DEMO --
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function slug(p) {
    const w = p.toLowerCase().match(/[a-z]{4,}/g) || ["feature"];
    const skip = new Set(["create", "make", "build", "write", "with", "that", "page", "into", "this", "from", "find", "every", "should"]);
    return w.find((x) => !skip.has(x)) || "feature";
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);

  function demoScript(req) {
    const p = req.prompt;
    const name = cap(slug(p));
    const v = req.attempt || 0;
    if (req.kind === "ask") {
      return {
        steps: [
          ["Exploring the repository structure", "ls -R src | head -40"],
          [`Searching for \`${slug(p)}\``, `rg -n "${slug(p)}" src`],
          ["Reading the most relevant files", "sed -n 1,80p src/App.jsx"],
        ],
        answer:
          `Here's what I found about **${p.slice(0, 80)}**.\n\n` +
          "### Overview\n- The app entry point is `src/App.jsx`, which renders the layout and routes.\n" +
          "- UI pieces live in `src/components/`; pages live in `src/pages/`.\n" +
          "- Shared helpers are in `src/utils/` and are covered by `tests/`.\n\n" +
          "### Relevant code\n```js\nexport default function App() {\n  return <Layout><Routes /></Layout>;\n}\n```\n\n" +
          "_This is a demo response. Connect a real agent in Settings → Agent connection._",
        diffs: [],
      };
    }
    if (req.kind === "review") {
      return {
        steps: [
          ["Fetching the changes to review", `git diff ${req.branch}...HEAD --stat`],
          ["Reading changed files", null],
          ["Running the test suite", "npm test"],
        ],
        answer:
          `## Review of \`${p.slice(0, 60)}\`\n\n` +
          "**P1 · Unhandled promise rejection** in `src/api/client.js:42`\n" +
          "The `fetch` call is not wrapped in `try/catch`, so a network error crashes the page.\n\n" +
          "**P2 · Missing input validation** in `src/pages/Login.jsx:18`\n" +
          "An empty email is sent to the server; validate before submitting.\n\n" +
          "**P3 · Duplicate helper** `formatDate` exists in two files; reuse `src/utils/date.js`.\n\n" +
          "**Testing**\n- ✅ `npm test` (24 passed)\n\n_Demo review. Connect a real agent in Settings._",
        diffs: [],
      };
    }
    const file = `src/components/${name}${v ? "V" + (v + 1) : ""}.jsx`;
    const variants = [
      ["useState", "form"],
      ["useReducer", "section"],
      ["useState", "div"],
      ["useMemo", "article"],
    ][v % 4];
    return {
      steps: [
        ["Exploring the repository structure", "ls -R src | head -40"],
        [`Reading \`src/App.jsx\``, "sed -n 1,60p src/App.jsx"],
        [`Creating \`${file}\``, null],
        ["Wiring the component into `src/App.jsx`", null],
        ["Running checks", "npm run lint && npm test"],
      ],
      answer:
        `### Summary\n- Added \`${file}\`, a ${variants[1]}-based \`${name}\` component using \`${variants[0]}\`\n` +
        `- Rendered \`<${name} />\` from \`src/App.jsx\`\n- Added a test in \`tests/${slug(p)}.test.jsx\`\n\n` +
        "### Testing\n- ✅ `npm run lint`\n- ✅ `npm test` (12 passed)\n\n" +
        "_Demo output. Connect a real agent in Settings → Agent connection._",
      diffs: [
        {
          path: file, status: "A",
          patch:
            `@@ -0,0 +1,15 @@\n+import { ${variants[0]} } from "react";\n+\n+export default function ${name}() {\n` +
            `+  const [value, setValue] = useState("");\n+\n+  return (\n+    <${variants[1]} className="${slug(p)}">\n` +
            `+      <h2>${name}</h2>\n+      <input value={value} onChange={(e) => setValue(e.target.value)} />\n` +
            `+      <button type="submit">Save</button>\n+    </${variants[1]}>\n+  );\n+}\n+\n+// Generated by Mbunie AI`,
        },
        {
          path: "src/App.jsx", status: "M",
          patch:
            `@@ -1,10 +1,11 @@\n import Header from "./components/Header";\n+import ${name} from "./components/${file.split("/").pop().replace(".jsx", "")}";\n \n` +
            ` export default function App() {\n   return (\n     <main>\n       <Header />\n-      <p>Welcome</p>\n+      <${name} />\n     </main>\n   );\n }`,
        },
        {
          path: `tests/${slug(p)}.test.jsx`, status: "A",
          patch:
            `@@ -0,0 +1,8 @@\n+import { render, screen } from "@testing-library/react";\n+import ${name} from "../${file.replace(".jsx", "")}";\n+\n` +
            `+test("renders ${name}", () => {\n+  render(<${name} />);\n+  expect(screen.getByText("${name}")).toBeInTheDocument();\n+});\n+`,
        },
      ],
    };
  }

  function runDemo(req, h) {
    let cancelled = false;
    const pace = { low: 0.6, medium: 1, high: 1.6 }[req.effort] || 1;
    (async () => {
      const s = demoScript(req);
      h.log?.({ text: `# ${req.environment?.name || "environment"} · ${req.branch} · ${req.model} (${req.effort})` });
      if (req.environment?.setup) {
        h.step?.({ text: "Setting up the environment" });
        await sleep(500 * pace);
        h.log?.({ text: `$ ${req.environment.setup}\n✓ setup finished` });
      }
      if (req.web) {
        h.step?.({ text: `Searching the web for documentation about \`${slug(req.prompt)}\`` });
        await sleep(600 * pace);
      }
      if (req.images?.length) {
        h.step?.({ text: `Looking at ${req.images.length} attached image${req.images.length > 1 ? "s" : ""}` });
        await sleep(500 * pace);
      }
      const rounds = req.goal ? 2 : 1;
      const plan = s.steps.map(([text]) => ({ text, status: "pending" }));
      const showPlan = (current) => h.plan?.({
        items: plan.map((p, i) => ({ ...p, status: i < current ? "done" : i === current ? "in_progress" : "pending" })),
      });
      for (let round = 1; round <= rounds; round++) {
        if (req.goal) h.step?.({ text: round === 1 ? `Planning towards the goal: ${req.goal}` : "Iteration 2: fixing what the first check found" });
        for (const [si, [text, cmd]] of s.steps.entries()) {
          if (cancelled) return;
          showPlan(si);
          h.step?.({ text });
          await sleep((500 + Math.random() * 700) * pace);
          // Commands that execute project code ask for approval first (when the UI wants that).
          if (cmd && /test|lint|install/.test(cmd) && h.approval) {
            const ok = await h.approval({ id: Math.random().toString(36).slice(2, 10), action: "run a command", detail: cmd });
            if (cancelled) return;
            if (!ok) { h.log?.({ text: `$ ${cmd}\n✗ skipped: not approved` }); continue; }
          }
          if (cmd) {
            const out = /test/.test(cmd) ? "✓ 12 passed (1.4s)" : /lint/.test(cmd) ? "✓ no problems" : "ok";
            h.log?.({ text: `$ ${cmd}\n${out}` });
          }
        }
        if (req.goal) {
          h.step?.({ text: round < rounds ? "Checking success criteria: 1 of 2 not met yet" : "Checking success criteria: all met ✓" });
          await sleep(500 * pace);
        }
      }
      showPlan(plan.length);
      for (const d of s.diffs) {
        if (cancelled) return;
        h.diff?.(d);
      }
      for (const w of s.answer.split(/(\s+)/)) {
        if (cancelled) return;
        h.token?.({ text: w });
        await sleep(10 + Math.random() * 18);
      }
      if (!cancelled) h.done?.({});
    })();
    return () => { cancelled = true; };
  }

  function chatDemo(req, h) {
    let cancelled = false;
    const q = (req.messages[req.messages.length - 1]?.content || "").trim();
    const answer =
      `This is a **demo reply** to:\n\n> ${q.slice(0, 200)}\n\n` +
      "Start the Mbunie AI server (`python3 server/mbunie_server.py`) to chat with your local Ollama models. " +
      "Replies stream in real time and support markdown:\n\n" +
      "| Feature | Status |\n|---|---|\n| Streaming | ✅ |\n| Code blocks | ✅ |\n| Images | ✅ (vision models) |\n\n" +
      "```python\nprint(\"Habari kutoka Mbunie AI!\")\n```";
    (async () => {
      await sleep(400);
      for (const w of answer.split(/(\s+)/)) {
        if (cancelled) return;
        h.token?.({ text: w });
        await sleep(12 + Math.random() * 20);
      }
      if (!cancelled) h.done?.({});
    })();
    return () => { cancelled = true; };
  }

  // ---------------------------------------------------------- add projects --
  async function cloneProject(body) {
    const r = await fetch(base() + "/projects/clone", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Server answered ${r.status}`);
    return j.project;
  }

  /** Uploads a .zip (Blob) as a new project; onProgress(0..1) while sending. */
  function uploadProject(name, blob, onProgress, signal) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", base() + "/projects/upload?name=" + encodeURIComponent(name));
      xhr.setRequestHeader("Content-Type", "application/zip");
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
      xhr.onload = () => {
        let j = {};
        try { j = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(j.project);
        else reject(new Error(j.error || `Server answered ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error("The upload failed. Check the connection and try again."));
      if (signal?.aborted) return reject(new Error("Cancelled"));
      signal?.addEventListener("abort", () => xhr.abort());
      xhr.onabort = () => reject(new Error("Cancelled"));
      xhr.send(blob);
    });
  }

  return { run, chat, ping, cloneProject, uploadProject, createPR, applyChanges, loadModels, loadProjects, loadAbout, configure, MODELS, DEMO_MODELS,
    get mode() { return conf.mode; } };
})();

export default BajuunAPI;
