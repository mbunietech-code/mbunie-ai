/* Mbunie AI: frontend. All backend calls go through window.BajuunAPI (api.js). */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const API = window.BajuunAPI;

  // ================================================================ storage ==
  // Signed in to the server: window.MBUNIE.me = { user, can_code } (set by auth.js). Each user gets
  // their own storage so people sharing a browser never see each other's chats and tasks.
  let ME = window.MBUNIE?.me || null;
  const NS = ME ? `u${ME.user.id}.` : "";
  const CAN_CODE = !ME || !!ME.can_code;
  const IS_ADMIN = !!ME && ME.user.role === "superadmin";
  const KEY = {
    tasks: `bajuun.${NS}tasks.v2`, envs: `bajuun.${NS}envs.v1`, settings: `bajuun.${NS}settings.v1`,
    autos: `bajuun.${NS}automations.v1`, integ: `bajuun.${NS}integrations.v1`, usage: `bajuun.${NS}usage.v1`,
    chats: `bajuun.${NS}chats.v1`,
  };
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  const timers = {};
  function write(key, value) {
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => {
      try { localStorage.setItem(key, JSON.stringify(value)); }
      catch { toast("Browser storage is full. Archive or delete old tasks."); }
    }, 150);
  }

  const DEFAULT_SETTINGS = {
    theme: "system", mode: "demo", endpoint: "http://127.0.0.1:8765/api",
    model: API.MODELS[0].id, effort: "medium", attempts: 1, permissions: "ask",
    location: "worktree", web: false, notify: false, instructions: "", memory: [],
    envId: "env-1", branch: "main",
  };
  // An environment with an empty repo becomes a new project folder on the server (projects/<name>).
  const DEFAULT_ENVS = [
    { id: "env-1", name: "my-first-app", repo: "", branches: ["main"], setup: "", internet: false, agents: "" },
  ];

  let settings = { ...DEFAULT_SETTINGS, ...read(KEY.settings, {}) };
  let envs = read(KEY.envs, DEFAULT_ENVS);
  let tasks = read(KEY.tasks, []);
  let autos = read(KEY.autos, []);
  let integ = read(KEY.integ, { mcp: [], skills: [] });
  let usage = read(KEY.usage, []);
  let chats = read(KEY.chats, []);
  for (const c of chats) for (const m of c.messages) if (m.streaming) { delete m.streaming; m.error = m.error || "Interrupted (page reloaded)"; }
  const saveChats = () => write(KEY.chats, chats);
  const chatById = (id) => chats.find((c) => c.id === id);

  // A reload kills any run that was in progress.
  for (const t of tasks) for (const v of t.versions) for (const tu of v.turns) {
    if (tu.status === "running") { tu.status = "stopped"; tu.error = "Interrupted (page reloaded)"; }
    for (const a of tu.approvals || []) if (a.state === "pending") a.state = "denied";
  }

  const saveTasks = () => write(KEY.tasks, tasks);
  // Who the assistant is; the server's config.json ("assistant") is the source of truth.
  let about = {
    name: "Mbunie AI", model_name: "Nova", owner: "Mbunietech", developer: "Amiri Bajuun", default: "Nova",
    models: [{ id: "nova", name: "Nova", role: "Chat and coding" }, { id: "baju", name: "Baju", role: "Coding" }, { id: "gao", name: "Gao", role: "Research" }],
  };
  const saveSettings = () => { write(KEY.settings, settings); API.configure({ mode: settings.mode, endpoint: settings.endpoint }); };

  // ================================================================= consts ==
  const PERMS = { readonly: "Read only", ask: "Ask before commands", auto: "Auto (workspace)", full: "Full access" };
  const LOCATIONS = { local: "Local", worktree: "Worktree", cloud: "Cloud" };
  const EFFORTS = { low: "Low", medium: "Medium", high: "High" };
  const KIND_LABEL = { ask: "Ask", code: "Code", review: "Review" };

  const LOGO = `<img class="mark" src="assets/logo-mark.png" alt="">`;
  const I = (d, extra = "") => `<svg viewBox="0 0 24 24" ${extra}>${d}</svg>`;
  const ICON = {
    code: I('<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/>'),
    chat: I('<path d="M4 5h16v11H9l-5 4z"/>'),
    review: I('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4M8.5 11l2 2 3.5-3.5"/>'),
    check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    chev: I('<path d="M9 6l6 6-6 6"/>', 'class="chev"'),
    down: I('<path d="M6 9l6 6 6-6"/>'),
    copy: I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
    retry: I('<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5"/>'),
    fork: I('<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M6 7v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7M12 12v5"/>'),
    archive: I('<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>'),
    unarchive: I('<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M12 17v-5M9.5 14.5L12 12l2.5 2.5"/>'),
    trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    file: I('<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>'),
    folder: I('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    branch: I('<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 8.2v7.6M18 10.2c0 4-6 3-11 6"/>'),
    cloud: I('<path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5z"/>'),
    spark: I('<path d="M12 3l2.5 5.5L20 11l-5.5 2.5L12 19l-2.5-5.5L4 11l5.5-2.5z"/>'),
    clip: I('<path d="M20 11.5l-8.3 8.3a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>'),
    globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    target: I('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
    shield: I('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'),
    layers: I('<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>'),
    brain: I('<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>'),
    send: I('<path d="M12 19V5M6 11l6-6 6 6"/>'),
    stop: I('<rect x="7" y="7" width="10" height="10" rx="1.5"/>'),
    pr: I('<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M6 8.2v7.6M18 15.8V9a3 3 0 0 0-3-3h-4M13 3.5L10.5 6 13 8.5"/>'),
    download: I('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
    terminal: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>'),
    eye: I('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    reload: I('<path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5M20 4v4.5h-4.5"/>'),
    x: I('<path d="M6 6l12 12M18 6L6 18"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>'),
    edit: I('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    play: I('<path d="M7 4l13 8-13 8z"/>'),
    clock: I('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'),
    plug: I('<path d="M9 3v4M15 3v4M7 7h10v4a5 5 0 0 1-10 0zM12 16v5"/>'),
    book: I('<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3"/>'),
    warn: I('<path d="M12 3l10 18H2zM12 10v4M12 17.5v.01"/>'),
    queue: I('<path d="M4 6h16M4 12h10M4 18h7M17 15l3 3-3 3"/>'),
    panel: I('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M15 4v16"/>'),
    list: I('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'),
    keyboard: I('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
    sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    at: I('<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>'),
    slash: I('<path d="M15 4L9 20"/>'),
    user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    rocket: I('<path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M14 4c3-1 6-1 6-1s0 3-1 6l-6 6-5-5z"/><circle cx="15" cy="9" r="1.5"/>'),
    gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    help: I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>'),
    mail: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'),
    logout: I('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10"/>'),
  };

  // ================================================================ helpers ==
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const byId = (id) => tasks.find((t) => t.id === id);
  const envById = (id) => envs.find((e) => e.id === id) || envs[0];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const opts = (map, sel) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}" ${k === String(sel) ? "selected" : ""}>${esc(v)}</option>`).join("");

  // ------------------------------------------------------------ model picker
  // A rich menu over the native <select> (which stays in the DOM, so existing change handlers keep working).
  const MODEL_TONES = { nova: "blue", baju: "green", gao: "violet" };
  const modelLook = (m) => {
    const id = (m && m.id) || "";
    const key = id.split(":")[1] || id;
    const provider = (m && m.provider) || "Mbunie AI";
    if (provider === "Mbunie AI" || !id.includes(":")) {
      return { group: "Mbunie AI", tone: MODEL_TONES[key.split(":")[0]] || "blue", mark: LOGO, own: true };
    }
    if (id.startsWith("anthropic:")) return { group: "Claude · Anthropic", tone: "amber", mark: "C" };
    if (id.startsWith("openai:")) return { group: "ChatGPT · OpenAI", tone: "teal", mark: "G" };
    return { group: provider, tone: "gray", mark: esc((m.name || "?")[0]) };
  };
  const modelAvatar = (m, cls = "") => {
    const l = modelLook(m);
    return `<span class="mavatar t-${l.tone} ${l.own ? "own" : ""} ${cls}">${l.mark}</span>`;
  };

  function enhanceModelSelect(sel) {
    if (!sel || sel.dataset.enhanced) return;
    sel.dataset.enhanced = "1";
    const host = sel.closest(".pill, .opt") || sel.parentElement;
    host.classList.add("model-pick");
    host.querySelector(":scope > svg")?.remove();
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mp-trigger";
    btn.setAttribute("aria-haspopup", "listbox");
    host.appendChild(btn);
    const current = () => API.MODELS.find((m) => m.id === sel.value) || { id: sel.value, name: sel.selectedOptions[0]?.textContent || "Model" };
    const paint = () => {
      const m = current();
      btn.innerHTML = `${modelAvatar(m, "sm")}<span class="mp-name">${esc(m.name)}</span>${ICON.chev}`;
      btn.title = `Model: ${m.name}`;
    };
    paint();
    sel.addEventListener("change", paint);

    let menu = null;
    const close = () => {
      menu?.remove(); menu = null;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", outside, true);
    };
    const outside = (e) => { if (!host.contains(e.target)) close(); };
    const choose = (id) => {
      if (id !== sel.value) { sel.value = id; sel.dispatchEvent(new Event("change", { bubbles: true })); }
      close(); btn.focus();
    };
    const open = () => {
      const groups = {};
      for (const m of API.MODELS) (groups[modelLook(m).group] ||= []).push(m);
      menu = document.createElement("div");
      menu.className = "mp-menu";
      menu.setAttribute("role", "listbox");
      menu.innerHTML = Object.entries(groups).map(([g, list]) => `<div class="mp-group">${esc(g)}</div>` + list.map((m) => `
        <button type="button" role="option" class="mp-item ${m.id === sel.value ? "on" : ""}" data-id="${esc(m.id)}" aria-selected="${m.id === sel.value}">
          ${modelAvatar(m)}<span class="mp-text"><b>${esc(m.name)}</b>${m.detail ? `<small>${esc(m.detail)}</small>` : ""}</span>
          <span class="mp-check">${ICON.check}</span>
        </button>`).join("")).join("");
      host.appendChild(menu);
      const r = host.getBoundingClientRect();
      menu.classList.toggle("up", window.innerHeight - r.bottom < Math.min(menu.offsetHeight + 16, 360) && r.top > window.innerHeight - r.bottom);
      menu.addEventListener("click", (e) => { const b = e.target.closest(".mp-item"); if (b) choose(b.dataset.id); });
      menu.addEventListener("keydown", (e) => {
        const items = [...menu.querySelectorAll(".mp-item")];
        const i = items.indexOf(document.activeElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
        } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); }
        else if (e.key === "Tab") close();
      });
      btn.setAttribute("aria-expanded", "true");
      (menu.querySelector(".mp-item.on") || menu.querySelector(".mp-item"))?.focus();
      document.addEventListener("pointerdown", outside, true);
    };
    btn.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); menu ? close() : open(); });
    btn.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" && !menu) { e.preventDefault(); open(); } });
  }

  function ago(ts) {
    const s = (Date.now() - ts) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    const d = Math.floor(s / 86400);
    return d === 1 ? "yesterday" : `${d}d ago`;
  }
  function dur(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  }

  function toast(msg, action) {
    const t = $("#toast");
    t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ""}`;
    t.classList.toggle("has-action", !!action);
    if (action) t.querySelector("button").onclick = () => { t.classList.remove("show"); action.fn(); };
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), action ? 5000 : 2400);
  }
  function copy(text, what = "Copied") {
    navigator.clipboard?.writeText(text).then(() => toast(what), () => toast("Could not copy"));
  }
  function download(name, text, type = "text/plain") {
    const url = URL.createObjectURL(new Blob([text], { type }));
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Full markdown (marked + DOMPurify) when the CDN scripts loaded, otherwise a small built-in renderer.
  if (window.marked && window.DOMPurify) {
    marked.setOptions({ gfm: true, breaks: true });
    DOMPurify.addHook("afterSanitizeAttributes", (n) => {
      if (n.tagName === "A") { n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener"); }
    });
  }
  function md(src) {
    if (window.marked && window.DOMPurify) return DOMPurify.sanitize(marked.parse(String(src || "")));
    return mdLite(src);
  }

  // Syntax-highlight code blocks and give each a language label and a copy button.
  function enhanceCode(root) {
    for (const code of root.querySelectorAll("pre > code")) {
      const pre = code.parentElement;
      if (pre.dataset.done) continue;
      pre.dataset.done = "1";
      const lang = (/language-([\w+-]+)/.exec(code.className) || [])[1] || "";
      if (window.hljs && lang && hljs.getLanguage(lang)) hljs.highlightElement(code);
      if (!pre.querySelector(".copy-btn")) pre.insertAdjacentHTML("afterbegin", `<button class="copy-btn" data-copy-code>Copy</button>`);
      if (lang) pre.insertAdjacentHTML("afterbegin", `<span class="code-lang">${esc(lang)}</span>`);
    }
  }

  const LANGS = { js: "javascript", jsx: "javascript", mjs: "javascript", ts: "typescript", tsx: "typescript", py: "python", rb: "ruby",
    go: "go", rs: "rust", java: "java", kt: "kotlin", c: "c", h: "c", cpp: "cpp", cs: "csharp", php: "php", css: "css", scss: "scss",
    html: "xml", xml: "xml", svg: "xml", vue: "xml", json: "json", yml: "yaml", yaml: "yaml", md: "markdown", sh: "bash", bash: "bash",
    sql: "sql", toml: "ini", ini: "ini", dockerfile: "dockerfile" };
  function hl(text, path) {
    const ext = path.split("/").pop().toLowerCase().split(".").pop();
    const lang = LANGS[ext];
    if (!window.hljs || !lang || !hljs.getLanguage(lang)) return esc(text);
    try { return hljs.highlight(text, { language: lang, ignoreIllegals: true }).value; } catch { return esc(text); }
  }

  // Small, safe markdown: fenced code, inline code, bold, italic, links, headings, lists, quotes.
  function mdLite(src) {
    const blocks = [];
    src = String(src || "").replace(/```(\w*)\n?([\s\S]*?)(```|$)/g, (_, lang, code) => {
      blocks.push(`<pre><button class="copy-btn" data-copy-code>Copy</button><code>${esc(code.replace(/\n$/, ""))}</code></pre>`);
      return `\u0000${blocks.length - 1}\u0000`;
    });
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,)!?]|$)/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    const out = [];
    let list = null, para = [];
    const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
    const flush = () => { if (para.length) { out.push(`<p>${para.map(inline).join("<br>")}</p>`); para = []; } };
    for (const line of src.split("\n")) {
      let m;
      if (/^\u0000\d+\u0000$/.test(line.trim())) { flush(); closeList(); out.push(line.trim()); }
      else if ((m = /^(#{1,3})\s+(.*)/.exec(line))) { flush(); closeList(); out.push(`<h3>${inline(m[2])}</h3>`); }
      else if ((m = /^\s*[-*]\s+(.*)/.exec(line))) { flush(); if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = /^\s*\d+[.)]\s+(.*)/.exec(line))) { flush(); if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = /^>\s?(.*)/.exec(line))) { flush(); closeList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
      else if (!line.trim()) { flush(); closeList(); }
      else { closeList(); para.push(line); }
    }
    flush(); closeList();
    return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
  }

  // =========================================================== task helpers ==
  const lastTurn = (v) => v.turns[v.turns.length - 1];

  function versionDiffs(v) {
    const map = new Map();
    for (const tu of v.turns) for (const d of tu.diffs || []) map.set(d.path, d);
    const off = new Set(v.discarded || []);
    return [...map.values()].map((d) => ({ ...d, discarded: off.has(d.path) }));
  }
  function stats(diffs) {
    let a = 0, d = 0, files = 0;
    for (const f of diffs) {
      if (f.discarded) continue;
      files++;
      for (const l of f.patch.split("\n")) {
        if (l.startsWith("+")) a++;
        else if (l.startsWith("-")) d++;
      }
    }
    return { a, d, files };
  }
  const statHtml = (s) => s.files ? `<span class="stat"><span class="a">+${s.a}</span> <span class="d">−${s.d}</span></span>` : "";

  function versionStatus(v) {
    const tu = lastTurn(v);
    if (!tu) return "done";
    if ((tu.approvals || []).some((a) => a.state === "pending")) return "waiting";
    return tu.status;
  }
  function taskStatus(t) {
    const st = t.versions.map(versionStatus);
    for (const s of ["waiting", "running", "error", "stopped"]) if (st.includes(s)) return s;
    return "done";
  }
  function badge(status) {
    return {
      running: '<span class="badge running">Working</span>',
      waiting: '<span class="badge running">Needs approval</span>',
      error: '<span class="badge error">Failed</span>',
      stopped: '<span class="badge">Stopped</span>',
    }[status] || "";
  }
  const kindIcon = (k) => k === "ask" ? ICON.chat : k === "review" ? ICON.review : ICON.code;

  function buildPatch(diffs) {
    return diffs.filter((f) => !f.discarded).map((f) => {
      const a = f.status === "A" ? "/dev/null" : `a/${f.path}`;
      const b = f.status === "D" ? "/dev/null" : `b/${f.path}`;
      return `diff --git a/${f.path} b/${f.path}\n--- ${a}\n+++ ${b}\n${f.patch}\n`;
    }).join("");
  }

  // ================================================================= router ==
  let route = { name: "home" };
  let homeFilter = "tasks";
  let query = "";

  function parseRoute() {
    const h = location.hash.replace(/^#\/?/, "");
    const [name, id] = h.split("/");
    if (name === "task" && byId(id) && CAN_CODE) return { name: "task", id };
    if (name === "chat") return { name: "chat", id: id && chatById(id) ? id : null };
    if (["profile", "upgrade", "personalization", "help", "settings"].includes(name)) return { name };
    if ((name === "admin" || name === "knowledge") && IS_ADMIN) return { name };
    if (!CAN_CODE) return { name: "chat", id: null };
    if (["reviews", "automations", "environments", "integrations"].includes(name)) return { name };
    if (name === "code") return { name: "home" };
    return { name: "chat", id: null };  // Chat is the default page
  }
  const go = (path) => { location.hash = "#/" + path; };

  function render() {
    route = parseRoute();
    const want = location.hash.replace(/^#\/?/, "").split("/")[0] || "home";
    if (want !== route.name && route.name === "chat" && !route.id) history.replaceState(null, "", "#/chat");
    $("#app").classList.remove("nav-open");
    $$(".main-nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === route.name));
    const view = $("#view");
    view.className = "view" + (route.name === "task" || route.name === "chat" ? " fixed" : "");
    const chatMode = route.name === "chat" || !CAN_CODE;
    $("#app").classList.toggle("sb-chat", chatMode);
    $$(".mode-switch a").forEach((a) => a.classList.toggle("active", a.dataset.mode === (chatMode ? "chat" : "code")));
    $("#newBtn").href = chatMode ? "#/chat" : "#/code";
    $("#newLabel").textContent = chatMode ? "New chat" : "New task";
    $("#recentLabel").textContent = chatMode ? "Chats" : "Recent";
    void view.offsetWidth;
    view.classList.add("enter");
    $("#topbarActions").innerHTML = "";
    delete $("#topbarActions").dataset.sig;
    ({ home: viewHome, task: viewTask, chat: viewChat, reviews: viewReviews, automations: viewAutomations,
       environments: viewEnvironments, integrations: viewIntegrations, settings: viewSettings,
       profile: viewProfile, upgrade: viewUpgrade, personalization: viewPersonalization, help: viewHelp, admin: viewAdmin, knowledge: viewKnowledge })[route.name]();
    renderProfileButton();
    renderSidebar();
    renderStatus();
  }

  function crumbs(html) { $("#crumbs").innerHTML = html; }

  // Coalesce stream events into one paint per frame, updating only live parts of the page.
  let paintQueued = false;
  function paint() {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      renderSidebar();
      if (route.name === "task") updateTask();
      else if (route.name === "chat") updateChat();
      else if (route.name === "home" || route.name === "reviews") updateTaskList();
    });
  }

  // ================================================================ sidebar ==
  function renderSidebar() {
    if (route.name === "chat" || !CAN_CODE) {
      const list = [...chats].sort((a, b) => b.updated - a.updated).slice(0, 60);
      $("#taskNav").innerHTML = list.length ? list.map((c) => `
        <a class="nav-item ${route.id === c.id ? "active" : ""}" href="#/chat/${c.id}">
          ${chatRuns.has(c.id) ? '<span class="spinner"></span>' : ""}<span class="t">${esc(c.title)}</span>
          <button class="nav-del" data-chat-del="${c.id}" title="Delete chat">${ICON.trash}</button></a>`).join("")
        : `<div class="nav-empty">No chats yet</div>`;
      return;
    }
    const list = tasks.filter((t) => !t.archived && (!query || t.title.toLowerCase().includes(query)))
      .sort((a, b) => b.updated - a.updated).slice(0, 40);
    $("#taskNav").innerHTML = list.length ? list.map((t) => {
      const st = taskStatus(t);
      return `<a class="nav-item ${route.id === t.id ? "active" : ""}" href="#/task/${t.id}">
        ${st === "running" || st === "waiting" ? '<span class="spinner"></span>' : kindIcon(t.kind)}
        <span class="t">${esc(t.title)}</span></a>`;
    }).join("") : `<div class="nav-empty">${query ? "No matching tasks" : "No tasks yet"}</div>`;
  }

  function renderStatus() {
    const demo = settings.mode === "demo";
    $("#statusLine").classList.toggle("online", !demo);
    $("#statusText").textContent = demo ? "Demo mode · not connected" : ME ? "Connected" : `Agent: ${settings.endpoint.replace(/^https?:\/\//, "")}`;
  }

  // =============================================================== composer ==
  let draftImages = [];
  let goalOn = false;

  function composerHtml({ placeholder, kinds, reviewTarget }) {
    const env = envById(settings.envId);
    const branches = env.branches.length ? env.branches : ["main"];
    return `
      <form class="composer" id="composer">
        <div class="attachments" id="attachments"></div>
        ${reviewTarget ? `<div class="review-target">
          <select class="select" id="optTarget">${opts({ uncommitted: "Uncommitted changes", base: "Against base branch", commit: "A specific commit", pr: "A pull request" }, "base")}</select></div>` : ""}
        <textarea id="prompt" rows="3" placeholder="${esc(placeholder)}"></textarea>
        <div class="goal-box ${goalOn && !reviewTarget ? "" : "hidden"}" id="goalBox">
          <label>${ICON.target} Success criteria <small>Mbunie AI keeps working until these are met</small></label>
          <textarea id="criteria" rows="2" placeholder="e.g. All tests pass and the page works on a 375px screen"></textarea>
        </div>
        <div class="composer-bar">
          <div class="pills">
            <label class="pill" title="Environment">${ICON.folder}<select id="optEnv">${envs.map((e) => `<option value="${e.id}" ${e.id === env.id ? "selected" : ""}>${esc(e.name)}</option>`).join("")}${API.mode === "http" ? '<option value="__add">+ Add project…</option>' : ""}</select></label>
            <label class="pill" title="Branch">${ICON.branch}<select id="optBranch">${branches.map((b) => `<option ${b === settings.branch ? "selected" : ""}>${esc(b)}</option>`).join("")}</select></label>
            <label class="pill" title="Where the agent runs">${ICON.cloud}<select id="optLocation">${opts(LOCATIONS, settings.location)}</select></label>
          </div>
          <div class="actions">
            <button type="button" class="icon-btn" data-action="attach" title="Attach images">${ICON.clip}</button>
            ${kinds.map(([k, label, primary]) => `<button type="submit" class="btn ${primary ? "primary" : ""}" data-kind="${k}">${label}</button>`).join("")}
          </div>
        </div>
      </form>
      <div class="options-row">
        <label class="opt" title="Model">${ICON.spark}<select id="optModel">${opts(Object.fromEntries(API.MODELS.map((m) => [m.id, m.name])), settings.model)}</select></label>
        <label class="opt" title="Reasoning effort">${ICON.brain}<select id="optEffort">${opts(EFFORTS, settings.effort)}</select></label>
        ${reviewTarget ? "" : `<label class="opt" title="Parallel attempts (multi-agent)">${ICON.layers}<select id="optAttempts">${opts({ 1: "1x", 2: "2x", 3: "3x", 4: "4x" }, settings.attempts)}</select></label>`}
        <label class="opt" title="Permissions">${ICON.shield}<select id="optPerm">${opts(PERMS, settings.permissions)}</select></label>
        <button type="button" class="opt toggle ${settings.web ? "on" : ""}" data-action="toggle-web" title="Web search">${ICON.globe}Web search</button>
        ${reviewTarget ? "" : `<button type="button" class="opt toggle ${goalOn ? "on" : ""}" data-action="toggle-goal" title="Goal mode">${ICON.target}Goal</button>`}
      </div>
      <input type="file" id="fileInput" accept="image/*" multiple hidden>`;
  }

  function bindComposer(onSubmit) {
    const form = $("#composer");
    const input = $("#prompt");
    let kind = $("#composer [type=submit].primary")?.dataset.kind || "code";
    $$("#composer [type=submit]").forEach((b) => b.addEventListener("click", () => { kind = b.dataset.kind; }));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text && !draftImages.length) { input.focus(); return; }
      onSubmit(text, kind);
      kind = $("#composer [type=submit].primary")?.dataset.kind || "code";
    });
    autosizeBind(input, () => form.requestSubmit());

    $("#optEnv").addEventListener("change", (e) => {
      if (e.target.value === "__add") { e.target.value = settings.envId; return addProjectModal(); }
      settings.envId = e.target.value;
      settings.branch = envById(settings.envId).branches[0] || "main";
      saveSettings();
      $("#optBranch").innerHTML = envById(settings.envId).branches.map((b) => `<option>${esc(b)}</option>`).join("");
    });
    for (const [id, key, num] of [["optBranch", "branch"], ["optLocation", "location"], ["optModel", "model"], ["optEffort", "effort"], ["optAttempts", "attempts", true], ["optPerm", "permissions"]]) {
      $("#" + id)?.addEventListener("change", (e) => { settings[key] = num ? +e.target.value : e.target.value; saveSettings(); });
    }
    enhanceModelSelect($("#optModel"));
    renderAttachments();
    input.focus();
  }

  function autosizeBind(el, submit, { plain = false } = {}) {
    const fit = () => { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 240) + "px"; };
    const comp = plain ? { update() {}, key: () => false, close() {} } : completions(el);
    el.addEventListener("input", () => { fit(); comp.update(); });
    el.addEventListener("keydown", (e) => {
      if (comp.key(e)) return;
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    });
    el.addEventListener("blur", () => setTimeout(comp.close, 150));
    el.addEventListener("paste", (e) => {
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
      if (files.length) { e.preventDefault(); addImages(files); }
    });
    fit();
  }

  // Images are downscaled so tasks still fit in browser storage.
  function addImages(files) {
    for (const f of files) {
      if (!f.type.startsWith("image/")) continue;
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
        const c = Object.assign(document.createElement("canvas"), { width: img.width * scale, height: img.height * scale });
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        draftImages.push({ name: f.name, url: c.toDataURL("image/jpeg", 0.82) });
        URL.revokeObjectURL(img.src);
        renderAttachments();
      };
      img.src = URL.createObjectURL(f);
    }
  }
  function renderAttachments() {
    const box = $("#attachments");
    if (!box) return;
    box.innerHTML = draftImages.map((im, i) => `<div class="thumb"><img src="${im.url}" alt="${esc(im.name)}"><button type="button" data-unattach="${i}" title="Remove">${ICON.x}</button></div>`).join("");
  }

  // ================================================================== home ===
  function viewHome() {
    crumbs("<b>Tasks</b>");
    $("#view").innerHTML = `
      <div class="page home">
        <div class="hero-bg" aria-hidden="true"></div>
        <a class="hero-badge" href="#/settings"><span class="dot"></span>Nova, Baju and Gao · Parallel agents and Goal mode</a>
        <h1 class="hero">What are we <span class="grad">building</span> next?</h1>
        <p class="hero-sub">Hand off a task. Mbunie AI plans it, writes the code, runs the tests and prepares a pull request.</p>
        ${composerHtml({ placeholder: "Describe a task, ask a question, or paste an error", kinds: [["ask", "Ask"], ["code", "Code", true]] })}
        <div class="suggestions">${[
          [ICON.code, "Build a feature", "Add a login page with form validation and tests", "Build a login page with form validation and tests"],
          [ICON.warn, "Fix a bug", "Find why the tests fail and fix the root cause", "Find the bug causing the failing tests and fix the root cause"],
          [ICON.chat, "Understand code", "Get a tour of how this codebase is organized", "Explain how this codebase is structured and where the main logic lives"],
          [ICON.shield, "Security check", "Scan for vulnerabilities and unsafe patterns", "Review this project for security vulnerabilities and suggest fixes"],
        ].map(([ic, title, desc, prompt]) => `<button class="suggestion" data-suggest="${esc(prompt)}"><span class="s-ic">${ic}</span><span class="s-body"><b>${esc(title)}</b><small>${esc(desc)}</small></span></button>`).join("")}</div>
        <div class="list-head">
          <div class="tabs">${[["tasks", "Tasks"], ["reviews", "Code reviews"], ["archived", "Archive"]]
            .map(([k, l]) => `<button class="tab ${homeFilter === k ? "active" : ""}" data-filter="${k}">${l}</button>`).join("")}</div>
          <span class="muted" id="taskCount"></span>
        </div>
        <ul class="task-list" id="taskList"></ul>
      </div>`;
    bindComposer((text, kind) => startTask(text, kind));
    updateTaskList();
  }

  function listFor(name) {
    const f = name === "reviews" ? "reviews" : homeFilter;
    return tasks.filter((t) => {
      if (query && !t.title.toLowerCase().includes(query)) return false;
      if (f === "archived") return t.archived;
      if (t.archived) return false;
      return f === "reviews" ? t.kind === "review" : t.kind !== "review";
    }).sort((a, b) => b.updated - a.updated);
  }

  function updateTaskList() {
    const ul = $("#taskList");
    if (!ul) return;
    const list = listFor(route.name);
    const count = $("#taskCount");
    if (count) count.textContent = list.length ? `${list.length} ${list.length === 1 ? "task" : "tasks"}` : "";
    if (!list.length) {
      ul.innerHTML = `<li class="empty">${ICON.code}<div>${homeFilter === "archived" && route.name === "home" ? "No archived tasks" : "Your tasks will show up here"}</div></li>`;
      return;
    }
    ul.innerHTML = list.map((t) => {
      const env = envById(t.envId);
      const s = stats(versionDiffs(t.versions[t.sel || 0]));
      return `<li class="task-row" data-open="${t.id}">
        <div class="body">
          <div class="title">${esc(t.title)}</div>
          <div class="meta">${ago(t.updated)} · ${esc(env.name)} · ${esc(t.branch)}
            ${t.attempts > 1 ? ` · ${t.attempts} versions` : ""}${t.goal ? " · Goal" : ""}${t.parent ? " · Fork" : ""}${t.automation ? " · Automation" : ""}</div>
        </div>
        <div class="right">${badge(taskStatus(t))}${t.pr ? `<span class="badge pr">${t.pr.number ? `PR #${t.pr.number}` : "Committed"}</span>` : ""}${statHtml(s)}
          <button class="row-btn" data-archive="${t.id}" title="${t.archived ? "Restore" : "Archive"}">${t.archived ? ICON.unarchive : ICON.archive}</button>
          ${t.archived ? `<button class="row-btn" data-delete="${t.id}" title="Delete">${ICON.trash}</button>` : ""}
        </div></li>`;
    }).join("");
  }

  // ================================================================ reviews ==
  function viewReviews() {
    crumbs("<b>Code review</b>");
    $("#view").innerHTML = `
      <div class="page narrow">
        <h1 class="page-title">Code review</h1>
        <p class="page-sub">Mbunie AI reads the changes and reports findings without modifying your files.</p>
        ${composerHtml({ placeholder: "What should be reviewed? A branch, commit SHA, PR URL, or focus areas (security, performance…)", kinds: [["review", "Start review", true]], reviewTarget: true })}
        <div class="list-head" style="margin-top:34px"><div class="tabs"><button class="tab active">Reviews</button></div><span class="muted" id="taskCount"></span></div>
        <ul class="task-list" id="taskList"></ul>
      </div>`;
    bindComposer((text) => {
      const target = $("#optTarget").selectedOptions[0].textContent;
      startTask(text || target, "review", `Review target: ${target}`);
    });
    updateTaskList();
  }

  // ============================================================ start / run ==
  function startTask(prompt, kind, extra = "", { navigate = true, automation = null } = {}) {
    const images = automation ? [] : draftImages;
    if (!automation) draftImages = [];
    const goal = !automation && kind === "code" && goalOn ? ($("#criteria")?.value.trim() || "The task is fully complete and all tests pass") : "";
    const attempts = kind === "code" ? settings.attempts : 1;
    const t = {
      id: uid(), title: (prompt || "Image task").split("\n")[0].slice(0, 80), kind,
      envId: settings.envId, branch: settings.branch, model: settings.model, effort: settings.effort,
      location: settings.location, permissions: settings.permissions, web: settings.web, goal, attempts,
      created: Date.now(), updated: Date.now(), archived: false, sel: 0, pr: null, queue: [],
      versions: Array.from({ length: attempts }, () => ({ turns: [], discarded: [] })),
      automation,
    };
    tasks.unshift(t);
    if (navigate) go(`task/${t.id}`);
    else paint();
    t.versions.forEach((_, vi) => runTurn(t, vi, prompt + (extra ? `\n\n${extra}` : ""), kind, images));
  }

  const running = new Map(); // "taskId:version" -> cancel()
  const approvals = new Map(); // approval id -> resolve(bool)

  function runTurn(t, vi, prompt, kind, images = []) {
    const v = t.versions[vi];
    const env = envById(t.envId);
    const history = v.turns.flatMap((tu) => [{ role: "user", content: tu.prompt }, { role: "assistant", content: tu.text }]);
    const turn = { prompt, kind, images, steps: [], logs: [], diffs: [], approvals: [], text: "", status: "running", start: Date.now() };
    v.turns.push(turn);
    t.updated = Date.now();
    saveTasks();
    paint();

    const key = `${t.id}:${vi}`;
    const finish = (status, error) => {
      if (!running.has(key)) return;
      running.delete(key);
      turn.status = status;
      if (error) turn.error = error;
      turn.end = Date.now();
      t.updated = Date.now();
      for (const a of turn.approvals) if (a.state === "pending") { a.state = "denied"; approvals.get(a.id)?.(false); approvals.delete(a.id); }
      usage.push({ at: turn.end, kind, ms: turn.end - turn.start, tokens: Math.round((turn.text.length + turn.logs.join("").length + prompt.length) / 4) });
      write(KEY.usage, usage.slice(-2000));
      saveTasks();
      paint();
      notifyDone(t, status);
      if (t.queue.length && ![...running.keys()].some((k) => k.startsWith(t.id + ":"))) {
        const next = t.queue.shift();
        runTurn(t, t.sel || 0, next.text, t.kind === "review" ? "ask" : next.kind, next.images);
      }
    };

    const cancel = API.run({
      task: t.id, attempt: vi, prompt, kind, model: t.model, effort: t.effort, branch: t.branch,
      location: t.location, permissions: t.permissions, web: t.web, goal: t.goal || null,
      images: images.map((im) => im.url),
      environment: { name: env.name, repo: env.repo, setup: env.setup, internet: env.internet, instructions: env.agents },
      instructions: settings.instructions, memory: settings.memory,
      mcp: integ.mcp.filter((m) => m.enabled), skills: integ.skills.filter((s) => s.enabled),
      history,
    }, {
      step: (e) => { turn.steps.push({ text: e.text }); paint(); },
      plan: (e) => { turn.plan = e.items; paint(); },
      log: (e) => {
        turn.logs.push(e.text);
        const cmd = /^\$ (.+)/.exec(e.text);
        const last = turn.steps[turn.steps.length - 1];
        if (cmd && last && !last.cmd) last.cmd = cmd[1];
        paint();
      },
      token: (e) => { turn.text += e.text; paint(); },
      usage: (e) => setUsage(e.usage),
      retract: () => {
        // Keep real reasoning, drop tool calls the model typed out as JSON.
        const thought = turn.text.replace(/```[\s\S]*?(```|$)/g, "").replace(/\{[\s\S]*\}/g, "").trim();
        if (thought.length > 3) turn.steps.push({ text: thought.length > 400 ? thought.slice(0, 400) + "…" : thought });
        turn.text = "";
        paint();
      },
      note: (e) => { turn.steps.push({ text: e.text }); paint(); },
      diff: (e) => {
        const i = turn.diffs.findIndex((d) => d.path === e.path);
        if (i >= 0) turn.diffs[i] = e; else turn.diffs.push(e);
        paint();
      },
      approval: (e) => new Promise((resolve) => {
        const perm = t.permissions;
        if (perm === "auto" || perm === "full") return resolve(true);
        if (perm === "readonly") return resolve(false);
        const a = { id: e.id || uid(), action: e.action, detail: e.detail, state: "pending" };
        turn.approvals.push(a);
        approvals.set(a.id, (ok) => { a.state = ok ? "allowed" : "denied"; resolve(ok); paint(); saveTasks(); });
        paint();
        notifyApproval(t);
      }),
      done: () => finish("done"),
      error: (e) => finish("error", e.text),
    });
    running.set(key, cancel);
  }

  function stopTask(t) {
    for (const [key, cancel] of running) {
      if (!key.startsWith(t.id + ":")) continue;
      cancel();
      const tu = lastTurn(t.versions[+key.split(":")[1]]);
      running.delete(key);
      tu.status = "stopped";
      tu.error = "Stopped by you";
      tu.end = Date.now();
      for (const a of tu.approvals) if (a.state === "pending") { a.state = "denied"; approvals.delete(a.id); }
    }
    t.queue = [];
    saveTasks();
    paint();
  }

  function notifyDone(t, status) {
    if (!settings.notify || !document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
    if ([...running.keys()].some((k) => k.startsWith(t.id + ":"))) return;
    new Notification(status === "done" ? "Mbunie AI finished a task" : "Mbunie AI task needs attention", { body: t.title });
  }
  function notifyApproval(t) {
    if (settings.notify && document.hidden && "Notification" in window && Notification.permission === "granted") {
      new Notification("Mbunie AI needs your approval", { body: t.title });
    }
  }

  // ================================================================== task ===
  let inspectorTab = "diff";
  const collapsed = new Set();
  let lastInspectorSig = "";

  function viewTask() {
    const t = byId(route.id);
    $("#view").innerHTML = `
      <div class="task-split ${settings.inspector === false || (t.kind !== "code" && !stats(versionDiffs(t.versions[t.sel || 0])).files) ? "no-inspector" : ""}" style="--left:${settings.split || 48}%">
        <div class="conversation">
          <div class="versions" id="versions"></div>
          <div class="thread" id="thread"></div>
          <button class="jump hidden" id="jumpBtn">${ICON.down}Jump to latest</button>
          <div class="queue" id="queue"></div>
          <div class="follow-wrap">
            <form class="composer follow" id="follow">
              <div class="attachments" id="attachments"></div>
              <textarea id="followInput" rows="1" placeholder="Request changes or ask a follow-up"></textarea>
              <div class="composer-bar">
                <span class="hint" id="followHint"></span>
                <div class="actions">
                  <button type="button" class="icon-btn" data-action="attach" title="Attach images">${ICON.clip}</button>
                  <button type="button" class="btn danger hidden" id="stopBtn">${ICON.stop}Stop</button>
                  <button type="submit" class="btn primary round" id="sendBtn" title="Send">${ICON.send}</button>
                </div>
              </div>
            </form>
            <input type="file" id="fileInput" accept="image/*" multiple hidden>
          </div>
        </div>
        <div class="resizer" id="resizer" title="Drag to resize"></div>
        <aside class="inspector">
          <div class="inspector-tabs">
            <button class="itab" data-itab="diff">Diff <span class="count" id="diffCount"></span></button>
            <button class="itab" data-itab="terminal">Terminal</button>
            <button class="itab" data-itab="preview">Preview</button>
            <span id="inspectorStat"></span>
          </div>
          <div class="panel" id="panel"></div>
        </aside>
      </div>`;
    const input = $("#followInput");
    autosizeBind(input, () => $("#follow").requestSubmit());
    $("#follow").addEventListener("submit", (e) => { e.preventDefault(); sendFollow(t); });
    $("#stopBtn").addEventListener("click", () => stopTask(t));
    const thread = $("#thread");
    thread.addEventListener("scroll", () => {
      $("#jumpBtn").classList.toggle("hidden", thread.scrollHeight - thread.scrollTop - thread.clientHeight < 200);
    });
    $("#jumpBtn").addEventListener("click", () => thread.scrollTo({ top: thread.scrollHeight, behavior: "smooth" }));
    bindResizer();
    lastInspectorSig = "";
    renderAttachments();
    renderInspectorTabs();
    updateTask(true);
    renderPreviewIfNeeded(t);
    const th = $("#thread");
    th.scrollTop = th.scrollHeight;
    input.focus();
  }

  function sendFollow(t) {
    const input = $("#followInput");
    const text = input.value.trim();
    if (!text && !draftImages.length) return;
    const images = draftImages;
    draftImages = [];
    input.value = "";
    input.dispatchEvent(new Event("input"));
    renderAttachments();
    const kind = t.kind === "review" ? "ask" : t.kind;
    if ([...running.keys()].some((k) => k.startsWith(t.id + ":"))) {
      t.queue.push({ text, images, kind });
      toast("Queued: Mbunie AI will do this next");
      saveTasks();
      paint();
      return;
    }
    runTurn(t, t.sel || 0, text, kind, images);
  }

  function updateTask(full) {
    const t = byId(route.id);
    if (!t || !$("#thread")) return;
    const env = envById(t.envId);
    const v = t.versions[t.sel || 0];
    const diffs = versionDiffs(v);
    const s = stats(diffs);
    const status = taskStatus(t);
    const busy = [...running.keys()].some((k) => k.startsWith(t.id + ":"));

    if (!renaming) crumbs(`<span>${esc(env.name)}</span><span class="sep">/</span><b class="rename" data-action="rename" title="Click to rename">${esc(t.title)}</b>`);
    const actions = `
      ${t.pr ? `<span class="badge pr" title="${esc(t.pr.branch || "")}">${ICON.pr}${t.pr.number ? `PR #${t.pr.number}` : "Committed"}${t.pr.demo ? " (demo)" : ""}</span>` : ""}
      <button class="icon-btn" data-action="toggle-inspector" title="Toggle side panel">${ICON.panel}</button>
      <button class="btn" data-action="archive-task" title="${t.archived ? "Restore" : "Archive"}">${t.archived ? ICON.unarchive : ICON.archive}<span class="lbl">${t.archived ? "Restore" : "Archive"}</span></button>
      <div class="split">
        <button class="btn primary" data-action="create-pr" ${!s.files || busy || t.pr ? "disabled" : ""}>${ICON.pr}<span class="lbl">${t.pr ? (t.pr.number ? "PR created" : "Committed") : "Create PR"}</span></button>
        <button class="btn primary" data-action="pr-menu" aria-label="More actions">${ICON.down}</button>
      </div>`;
    if ($("#topbarActions").dataset.sig !== actions) {
      $("#topbarActions").innerHTML = actions;
      $("#topbarActions").dataset.sig = actions;
    }

    // versions (parallel attempts)
    const vbar = $("#versions");
    vbar.classList.toggle("hidden", t.versions.length < 2);
    if (t.versions.length > 1) {
      vbar.innerHTML = t.versions.map((vv, i) => {
        const st = versionStatus(vv);
        return `<button class="version ${i === (t.sel || 0) ? "active" : ""}" data-version="${i}">
          ${st === "running" || st === "waiting" ? '<span class="spinner"></span>' : st === "error" ? ICON.warn : ""}Version ${i + 1} ${statHtml(stats(versionDiffs(vv)))}</button>`;
      }).join("");
    }

    // thread
    const th = $("#thread");
    const nearBottom = full || th.scrollHeight - th.scrollTop - th.clientHeight < 140;
    th.innerHTML = metaHtml(t, env) + v.turns.map((tu, i) => turnHtml(t, v, tu, i, diffs)).join("");
    enhanceCode(th);
    const ed = $("#editInput");
    if (ed && document.activeElement !== ed) { ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length); }
    if (nearBottom && !ed) th.scrollTop = th.scrollHeight;

    // queue (follow-up steering)
    $("#queue").innerHTML = t.queue.map((q, i) => `<div class="queued">${ICON.queue}<span>${esc(q.text || "Image")}</span><button data-unqueue="${i}" title="Remove">${ICON.x}</button></div>`).join("");

    $("#stopBtn").classList.toggle("hidden", !busy);
    $("#sendBtn").title = busy ? "Queue for after this run" : "Send";
    $("#followHint").textContent = busy ? (status === "waiting" ? "Waiting for your approval" : "Working… new messages are queued") : `${KIND_LABEL[t.kind === "review" ? "ask" : t.kind]} · ${PERMS[t.permissions]}`;

    // inspector (only when something changed, to keep scroll and the preview iframe)
    $("#diffCount").textContent = s.files || "";
    $("#inspectorStat").innerHTML = statHtml(s);
    const sig = JSON.stringify([inspectorTab, t.sel, status, diffs.map((d) => [d.path, d.patch.length, d.discarded]), v.turns.map((tu) => tu.logs.length), [...collapsed]]);
    if (sig !== lastInspectorSig && inspectorTab !== "preview") {
      lastInspectorSig = sig;
      renderPanel(t, v, diffs);
    }
  }

  function metaHtml(t, env) {
    const chips = [
      [ICON.folder, env.repo], [ICON.branch, t.branch], [ICON.cloud, LOCATIONS[t.location]],
      [ICON.spark, `${API.MODELS.find((m) => m.id === t.model)?.name || t.model} · ${EFFORTS[t.effort]}`],
      [ICON.shield, PERMS[t.permissions]],
      ...(t.web ? [[ICON.globe, "Web search"]] : []),
      ...(t.attempts > 1 ? [[ICON.layers, `${t.attempts} attempts`]] : []),
    ];
    return `<div class="task-meta">${chips.map(([ic, l]) => `<span>${ic}${esc(l)}</span>`).join("")}</div>
      ${t.goal ? `<div class="goal-card">${ICON.target}<div><b>Goal mode</b><div>${esc(t.goal)}</div></div></div>` : ""}
      ${t.parent ? `<div class="fork-note">${ICON.fork}Forked from <a href="#/task/${t.parent}">${esc(byId(t.parent)?.title || "a deleted task")}</a></div>` : ""}`;
  }

  function turnHtml(t, v, tu, i, diffs) {
    const live = tu.status === "running";
    const images = (tu.images || []).map((im) => `<img src="${im.url}" alt="${esc(im.name)}">`).join("");
    const isEditing = editing && editing.task === t.id && editing.turn === i;
    const user = `<div class="msg user"><div class="kind">${KIND_LABEL[tu.kind]}</div>
      ${images ? `<div class="msg-images">${images}</div>` : ""}
      ${isEditing ? `<div class="edit-box"><textarea id="editInput" rows="3">${esc(editing.text)}</textarea>
          <div class="edit-actions"><span class="hint">Later messages in this version will be replaced</span>
          <button class="btn" data-edit-cancel>Cancel</button><button class="btn primary" data-edit-save>Save & resend</button></div></div>`
        : tu.prompt ? `<div class="bubble-wrap"><button class="edit-btn" data-edit="${i}" title="Edit message">${ICON.edit}</button><div class="bubble">${esc(tu.prompt)}</div></div>` : ""}</div>`;

    const elapsed = dur((tu.end || Date.now()) - tu.start);
    const steps = tu.steps.map((s, j) => {
      const isLive = live && j === tu.steps.length - 1 && !tu.text;
      return `<li class="${isLive ? "live" : "done"}">${md(s.text).replace(/^<p>|<\/p>\s*$/g, "")}${s.cmd ? `<span class="cmd">$ ${esc(s.cmd)}</span>` : ""}</li>`;
    }).join("");
    const plan = tu.plan?.length ? `
      <div class="plan">
        <div class="plan-head">${ICON.list}<b>Plan</b><span class="muted">${tu.plan.filter((p) => p.status === "done").length} of ${tu.plan.length} done</span></div>
        <ul>${tu.plan.map((p) => `<li class="${p.status}"><span class="pi">${p.status === "done" ? ICON.check : p.status === "in_progress" && live ? '<span class="spinner"></span>' : ""}</span><span>${md(p.text).replace(/^<p>|<\/p>\s*$/g, "")}</span></li>`).join("")}</ul>
      </div>` : "";
    const open = live || tu.open;
    const worklog = tu.steps.length || live ? `
      <details class="worklog" data-turn="${i}" ${open ? "open" : ""}>
        <summary>${live ? `<span class="shimmer">Working for ${elapsed}</span>` : `Worked for ${elapsed}`}${tu.steps.length ? ICON.chev : ""}</summary>
        ${tu.steps.length ? `<ol>${steps}</ol>` : ""}
      </details>` : "";

    const ap = (tu.approvals || []).map((a) => a.state === "pending" ? `
      <div class="approval">
        <div class="ap-head">${ICON.shield}<b>Mbunie AI wants to ${esc(a.action)}</b></div>
        ${a.detail ? `<pre>${esc(a.detail)}</pre>` : ""}
        <div class="ap-actions">
          <button class="btn primary" data-approve="${a.id}" data-allow="1">Allow</button>
          <button class="btn" data-approve="${a.id}" data-allow="always">Always allow in this task</button>
          <button class="btn danger" data-approve="${a.id}" data-allow="0">Deny</button>
        </div>
      </div>` : `<div class="ap-done">${a.state === "allowed" ? ICON.check : ICON.x}${a.state === "allowed" ? "Allowed" : "Denied"}: ${esc(a.action)} <code>${esc(a.detail || "")}</code></div>`).join("");

    const isLast = i === v.turns.length - 1;
    const s = stats(isLast ? diffs : (tu.diffs || []));
    const fileList = isLast ? diffs : (tu.diffs || []);
    const changes = !live && s.files ? `
      <div class="changes">
        <div class="changes-head"><span>${s.files} file${s.files === 1 ? "" : "s"} changed</span>${statHtml(s)}</div>
        ${fileList.filter((f) => !f.discarded).map((f) => { const fs = stats([f]); return `<button class="change" data-jump="${esc(f.path)}">${ICON.file}<span class="path">${esc(f.path)}</span>${statHtml(fs)}</button>`; }).join("")}
      </div>` : "";

    const actions = !live && (tu.text || tu.error) ? `<div class="msg-actions">
      <button data-copy-turn="${i}" title="Copy">${ICON.copy}</button>
      ${isLast ? `<button data-retry="${i}" title="Retry">${ICON.retry}</button>` : ""}
      <button data-fork="${i}" title="Fork a new task from here">${ICON.fork}</button></div>` : "";

    return user + `<div class="msg agent">
      <div class="agent-head"><span class="logo sm">${LOGO}</span><b>Mbunie AI</b><span class="muted">${esc(API.MODELS.find((m) => m.id === t.model)?.name || t.model)}</span></div>
      ${plan}${worklog}${ap}
      <div class="md ${live && !tu.approvals.some((a) => a.state === "pending") && (tu.text || !tu.steps.length) ? "caret" : ""}">${md(tu.text)}</div>
      ${tu.error ? `<div class="error-text">${ICON.warn} ${esc(tu.error)}</div>` : ""}
      ${changes}${actions}</div>`;
  }

  function renderInspectorTabs() {
    $$(".itab").forEach((b) => b.classList.toggle("active", b.dataset.itab === inspectorTab));
  }

  function renderPanel(t, v, diffs) {
    const panel = $("#panel");
    if (inspectorTab === "diff") {
      panel.className = "panel";
      panel.innerHTML = diffs.length ? diffs.map((f) => diffHtml(t, f)).join("")
        : `<div class="panel-empty">${taskStatus(t) === "running" ? "Changes will appear here as Mbunie AI works" : t.kind === "code" ? "No file changes in this version" : "This task doesn't change files"}</div>`;
    } else if (inspectorTab === "terminal") {
      panel.className = "panel terminal";
      const lines = v.turns.flatMap((tu) => tu.logs);
      panel.innerHTML = `<pre class="logs">${lines.length ? lines.map((l) => esc(l)
        .replace(/^(\$ .*)$/gm, '<span class="c">$1</span>')
        .replace(/^(✓.*)$/gm, '<span class="ok">$1</span>')
        .replace(/^(#.*)$/gm, '<span class="dim">$1</span>')).join("\n\n") : '<span class="dim">No terminal output yet</span>'}</pre>`;
      panel.scrollTop = panel.scrollHeight;
    }
  }

  function diffHtml(t, f) {
    const key = `${t.id}:${t.sel}:${f.path}`;
    let o = 0, n = 0;
    const lines = f.patch.split("\n").map((l) => {
      const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(l);
      if (h) { o = +h[1]; n = +h[2]; return `<div class="ln hunk">${esc(l)}</div>`; }
      if (l.startsWith("\\")) return `<div class="ln meta">${esc(l.slice(2))}</div>`;
      const body = hl(l.slice(1), f.path);
      if (l[0] === "+") return `<div class="ln add"><span class="n"></span><span class="n">${n++}</span><span class="s">+</span><span>${body}</span></div>`;
      if (l[0] === "-") return `<div class="ln del"><span class="n">${o++}</span><span class="n"></span><span class="s">−</span><span>${body}</span></div>`;
      return `<div class="ln"><span class="n">${o++}</span><span class="n">${n++}</span><span class="s"></span><span>${body}</span></div>`;
    }).join("");
    const tag = { A: "Added", M: "Modified", D: "Deleted" }[f.status] || f.status;
    return `<div class="file-diff ${collapsed.has(key) ? "collapsed" : ""} ${f.discarded ? "discarded" : ""}" data-file="${esc(f.path)}">
      <div class="file-head" data-collapse="${esc(key)}">${ICON.down.replace("<svg", '<svg class="chev"')}
        <span class="name">${esc(f.path)}</span>${statHtml(stats([{ ...f, discarded: false }]))}<span class="tag ${f.status}">${tag}</span>
        <button class="mini" data-discard="${esc(f.path)}" title="${f.discarded ? "Keep this change" : "Discard this change"}">${f.discarded ? "Restore" : "Discard"}</button>
      </div><div class="diff">${lines}</div></div>`;
  }

  function renderPreviewIfNeeded(t) {
    if (inspectorTab !== "preview") return;
    const panel = $("#panel");
    panel.className = "panel preview";
    const url = t.previewUrl || "http://localhost:3000";
    panel.innerHTML = `
      <form class="preview-bar" id="previewForm">
        <button type="button" class="icon-btn" data-action="reload-preview" title="Reload">${ICON.reload}</button>
        <input class="input" id="previewUrl" value="${esc(url)}" spellcheck="false">
        <button class="btn" type="submit">Open</button>
      </form>
      ${t.previewUrl ? `<iframe id="previewFrame" src="${esc(t.previewUrl)}" sandbox="allow-scripts allow-forms allow-same-origin allow-popups"></iframe>`
        : `<div class="panel-empty">Enter the URL of your dev server to preview the app here while Mbunie AI works.</div>`}`;
    $("#previewForm").addEventListener("submit", (e) => {
      e.preventDefault();
      let u = $("#previewUrl").value.trim();
      if (u && !/^https?:\/\//.test(u)) u = "http://" + u;
      t.previewUrl = u;
      saveTasks();
      renderPreviewIfNeeded(t);
    });
  }

  function forkTask(t, ti) {
    const v = t.versions[t.sel || 0];
    const f = {
      ...clone(t), id: uid(), title: t.title, parent: t.id, created: Date.now(), updated: Date.now(),
      archived: false, sel: 0, pr: null, queue: [], attempts: 1,
      versions: [{ turns: clone(v.turns.slice(0, ti + 1)), discarded: [...(v.discarded || [])] }],
    };
    tasks.unshift(f);
    saveTasks();
    toast("Forked into a new task");
    go(`task/${f.id}`);
  }

  async function createPR(t, draft) {
    const v = t.versions[t.sel || 0];
    const patch = buildPatch(versionDiffs(v));
    if (!patch) return;
    toast(draft ? "Creating draft PR…" : "Creating PR…");
    try {
      const r = await API.createPR({ task: t.id, attempt: t.sel || 0, title: t.title, branch: t.branch, draft, patch });
      t.pr = { number: r.number, url: r.url, demo: !!r.demo, draft, local: !!r.local, branch: r.branch };
      saveTasks();
      paint();
      toast(r.demo ? `Demo mode: PR #${r.number} was simulated, nothing was pushed`
        : r.local ? r.message : `PR #${r.number} created`);
    } catch (e) {
      toast(`Could not create PR: ${e.message}`);
    }
  }

  function prMenu(anchor, t) {
    closeMenus();
    const patch = buildPatch(versionDiffs(t.versions[t.sel || 0]));
    const menu = document.createElement("div");
    menu.className = "menu";
    menu.innerHTML = `
      <button data-m="draft" ${!patch || t.pr ? "disabled" : ""}>${ICON.pr}Create draft PR</button>
      ${t.pr?.url ? `<button data-m="open">${ICON.eye}Open PR</button>` : ""}
      <hr>
      <button data-m="patch" ${patch ? "" : "disabled"}>${ICON.copy}Copy patch</button>
      <button data-m="apply" ${patch ? "" : "disabled"}>${ICON.terminal}Copy git apply command</button>
      <button data-m="download" ${patch ? "" : "disabled"}>${ICON.download}Download .patch</button>
      <hr>
      ${API.mode === "http" && t.location !== "local" ? `<button data-m="apply" ${patch ? "" : "disabled"}>${ICON.download}Apply changes to project</button>` : ""}
      <button data-m="fork">${ICON.fork}Fork task</button>`;
    anchor.parentElement.appendChild(menu);
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("[data-m]");
      if (!b || b.disabled) return;
      closeMenus();
      const m = b.dataset.m;
      if (m === "draft") createPR(t, true);
      if (m === "open") window.open(t.pr.url, "_blank", "noopener");
      if (m === "patch") copy(patch, "Patch copied");
      if (m === "apply") copy(`git apply <<'BAJUUN_PATCH'\n${patch}BAJUUN_PATCH`, "git apply command copied");
      if (m === "download") download(`bajuun-${t.id}.patch`, patch, "text/x-diff");
      if (m === "fork") forkTask(t, t.versions[t.sel || 0].turns.length - 1);
      if (m === "apply") API.applyChanges({ task: t.id, attempt: t.sel || 0 }).then((r) => toast(r.message), (e) => toast(e.message));
    });
  }
  const closeMenus = () => $$(".menu").forEach((m) => m.remove());

  // =========================================================== automations ==
  const SCHEDULES = { hourly: "Every hour", daily: "Every day", weekdays: "Weekdays", weekly: "Every week" };
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function nextRun(a, from) {
    if (a.schedule === "hourly") return from + 3600000;
    const [h, m] = (a.time || "09:00").split(":").map(Number);
    const d = new Date(from);
    d.setHours(h, m, 0, 0);
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    for (let i = 0; i < 8; i++) {
      const day = d.getDay();
      if (a.schedule === "daily" || (a.schedule === "weekdays" && day > 0 && day < 6) || (a.schedule === "weekly" && day === +a.day)) break;
      d.setDate(d.getDate() + 1);
    }
    return d.getTime();
  }
  function runAutomation(a) {
    a.lastRun = Date.now();
    write(KEY.autos, autos);
    const saved = { envId: settings.envId, branch: settings.branch, attempts: settings.attempts };
    settings.envId = a.envId;
    settings.branch = envById(a.envId).branches[0] || "main";
    settings.attempts = 1;
    startTask(a.prompt, a.kind || "code", `Automation: ${a.name}`, { navigate: false, automation: a.id });
    Object.assign(settings, saved);
    toast(`Automation started: ${a.name}`);
    if (route.name === "automations") viewAutomations();
  }
  setInterval(() => {
    const now = Date.now();
    for (const a of autos) if (a.enabled && now >= nextRun(a, a.lastRun || a.created)) runAutomation(a);
  }, 30000);

  function viewAutomations() {
    crumbs("<b>Automations</b>");
    $("#view").innerHTML = `
      <div class="page narrow">
        <div class="page-head"><div><h1 class="page-title">Automations</h1>
          <p class="page-sub">Recurring tasks, like checking for bugs, summarizing failures or reviewing new changes. They run while Mbunie AI is open.</p></div>
          <button class="btn primary" data-action="new-auto">${ICON.plus}New automation</button></div>
        <div class="cards">${autos.length ? autos.map((a) => `
          <div class="card">
            <h3>${ICON.clock}${esc(a.name)}</h3>
            <div class="row">${ICON.folder}<span>${esc(envById(a.envId).name)}</span></div>
            <div class="row">${ICON.clock}<span>${SCHEDULES[a.schedule]}${a.schedule === "hourly" ? "" : ` at ${esc(a.time)}`}${a.schedule === "weekly" ? ` on ${DAYS[a.day]}` : ""}</span></div>
            <div class="row muted"><span>${a.enabled ? `Next: ${new Date(nextRun(a, a.lastRun || a.created)).toLocaleString()}` : "Paused"}</span></div>
            <div class="foot">
              <label class="switch" title="Enabled"><input type="checkbox" data-auto-toggle="${a.id}" ${a.enabled ? "checked" : ""}><span></span></label>
              <span style="flex:1"></span>
              <button class="btn" data-auto-run="${a.id}">${ICON.play}Run now</button>
              <button class="icon-btn" data-auto-edit="${a.id}" title="Edit">${ICON.edit}</button>
              <button class="icon-btn" data-auto-del="${a.id}" title="Delete">${ICON.trash}</button>
            </div>
          </div>`).join("") : ""}
          <button class="card add" data-action="new-auto">${ICON.plus}<span>Create an automation</span></button>
        </div>
      </div>`;
  }

  function autoModal(a) {
    const isNew = !a;
    a = a || { id: uid(), name: "", prompt: "", envId: settings.envId, kind: "code", schedule: "daily", time: "09:00", day: 1, enabled: true, created: Date.now() };
    modal(`
      <h2>${isNew ? "New automation" : "Edit automation"}</h2>
      <form class="form" id="mform">
        <label>Name<input class="input" name="name" required value="${esc(a.name)}" placeholder="Nightly bug check"></label>
        <label>Instructions<textarea class="textarea" name="prompt" required placeholder="Run the test suite, find failing tests and fix them">${esc(a.prompt)}</textarea></label>
        <div class="row2">
          <label>Environment<select class="select" name="envId">${envs.map((e) => `<option value="${e.id}" ${e.id === a.envId ? "selected" : ""}>${esc(e.name)}</option>`).join("")}</select></label>
          <label>Type<select class="select" name="kind">${opts({ code: "Code", ask: "Ask", review: "Review" }, a.kind)}</select></label>
        </div>
        <div class="row2">
          <label>Schedule<select class="select" name="schedule">${opts(SCHEDULES, a.schedule)}</select></label>
          <label>Time<input class="input" type="time" name="time" value="${esc(a.time)}"></label>
        </div>
        <label>Day (weekly)<select class="select" name="day">${opts(Object.fromEntries(DAYS.map((d, i) => [i, d])), a.day)}</select></label>
        <div class="foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary">${isNew ? "Create" : "Save"}</button></div>
      </form>`, (data) => {
      Object.assign(a, data, { day: +data.day });
      if (isNew) autos.push(a);
      write(KEY.autos, autos);
      viewAutomations();
    });
  }

  // ========================================================== environments ==
  function viewEnvironments() {
    crumbs("<b>Environments</b>");
    $("#view").innerHTML = `
      <div class="page narrow">
        <div class="page-head"><div><h1 class="page-title">Environments</h1>
          <p class="page-sub">A repository plus everything the agent needs to work on it: setup script, internet access and project instructions (AGENTS.md).</p></div>
          <div class="inline-actions">${API.mode === "http" ? `<button class="btn primary" data-action="add-project">${ICON.download}Add project</button>` : ""}
          <button class="btn" data-action="new-env">${ICON.plus}New environment</button></div></div>
        <div class="cards">${envs.map((e) => `
          <div class="card">
            <h3>${ICON.folder}${esc(e.name)}</h3>
            <div class="row">${ICON.code}<span>${esc(e.repo || "No repository")}</span></div>
            <div class="row">${ICON.branch}<span>${esc(e.branches.join(", "))}</span></div>
            <div class="row">${ICON.terminal}<span class="mono">${esc(e.setup || "No setup script")}</span></div>
            <div class="row">${ICON.globe}<span>Internet access ${e.internet ? "on" : "off"}</span></div>
            ${e.agents ? `<div class="row">${ICON.book}<span>Has project instructions</span></div>` : ""}
            <div class="foot"><span style="flex:1"></span>
              <button class="icon-btn" data-env-edit="${e.id}" title="Edit">${ICON.edit}</button>
              <button class="icon-btn" data-env-del="${e.id}" title="Delete">${ICON.trash}</button></div>
          </div>`).join("")}
          <button class="card add" data-action="new-env">${ICON.plus}<span>Create an environment</span></button>
        </div>
      </div>`;
  }

  function envModal(e) {
    const isNew = !e;
    e = e || { id: "env-" + uid(), name: "", repo: "", branches: ["main"], setup: "", internet: false, agents: "" };
    modal(`
      <h2>${isNew ? "New environment" : "Edit environment"}</h2>
      <form class="form" id="mform">
        <div class="row2">
          <label>Name<input class="input" name="name" required value="${esc(e.name)}" placeholder="my-app"></label>
          <label>Repository<input class="input" name="repo" value="${esc(e.repo)}" placeholder="Empty = new folder in projects/, or /path/to/folder"></label>
        </div>
        <label>Branches <small>comma separated, first one is the default</small><input class="input" name="branches" value="${esc(e.branches.join(", "))}"></label>
        <label>Setup script <small>runs before each task</small><textarea class="textarea mono" name="setup" placeholder="npm install">${esc(e.setup)}</textarea></label>
        <label>Project instructions (AGENTS.md) <small>conventions, commands, things to avoid</small><textarea class="textarea" name="agents" placeholder="Use pnpm. Run 'pnpm test' before finishing. Never edit migrations.">${esc(e.agents)}</textarea></label>
        <label class="inline"><span class="switch"><input type="checkbox" name="internet" ${e.internet ? "checked" : ""}><span></span></span>Allow internet access while the agent works</label>
        <div class="foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary">${isNew ? "Create" : "Save"}</button></div>
      </form>`, (data, form) => {
      Object.assign(e, data, {
        branches: data.branches.split(",").map((b) => b.trim()).filter(Boolean),
        internet: form.internet.checked,
      });
      if (!e.branches.length) e.branches = ["main"];
      if (isNew) envs.push(e);
      write(KEY.envs, envs);
      viewEnvironments();
    });
  }

  // ========================================================== add project ===
  // Bring code in from a git repository (clone) or from this device (a folder or a .zip upload).
  const SKIP_DIRS = new Set(["node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".cache", "target", ".gradle", ".idea"]);

  function loadJSZip() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    return new Promise((resolve, reject) => {
      const sc = Object.assign(document.createElement("script"), { src: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js" });
      sc.onload = () => resolve(window.JSZip);
      sc.onerror = () => reject(new Error("Could not load the zip tool. Check the internet connection, or upload a .zip file instead."));
      document.head.appendChild(sc);
    });
  }

  function addProjectModal(tab = "repo") {
    let picked = null; // { kind: "zip", file } or { kind: "folder", files, name }
    $("#modalRoot").innerHTML = `
      <div class="modal add-project" role="dialog" aria-modal="true">
        <h2>Add a project</h2>
        <div class="seg wide" role="tablist">
          <button class="${tab === "repo" ? "on" : ""}" data-ap-tab="repo">${ICON.branch}From a repository</button>
          <button class="${tab === "device" ? "on" : ""}" data-ap-tab="device">${ICON.download}From this device</button>
        </div>
        <form class="form" id="apForm">
          <div class="ap-pane ${tab === "repo" ? "" : "hidden"}" data-pane="repo">
            <label>Repository URL<input class="input mono" name="url" placeholder="https://github.com/user/project.git" autocomplete="off"></label>
            <div class="row2">
              <label>Project name<input class="input" name="rname" placeholder="from the URL"></label>
              <label>Branch<input class="input" name="branch" placeholder="Default branch (optional)"></label>
            </div>
            <p class="hint">Public repositories work right away. For a private one, use a URL with an access token.</p>
          </div>
          <div class="ap-pane ${tab === "device" ? "" : "hidden"}" data-pane="device">
            <div class="drop" id="apDrop">
              ${ICON.folder}
              <b>Choose a folder or a .zip file</b>
              <span class="hint">node_modules, build output and virtual environments are left out automatically</span>
              <div class="inline-actions"><button type="button" class="btn" id="apFolderBtn">${ICON.folder}Choose folder</button>
                <button type="button" class="btn" id="apZipBtn">${ICON.file}Choose .zip</button></div>
              <div class="picked hidden" id="apPicked"></div>
            </div>
            <input type="file" id="apFolder" webkitdirectory directory multiple hidden>
            <input type="file" id="apZip" accept=".zip,application/zip" hidden>
            <label>Project name<input class="input" name="dname" placeholder="from the folder"></label>
          </div>
          <div class="ap-progress hidden" id="apProgress"><div class="bar"><i></i></div><span></span></div>
          <div class="auth-msg error" id="apError"></div>
          <div class="foot"><button type="button" class="btn" data-action="close-modal">Cancel</button>
            <button class="btn primary" id="apSubmit">Add project</button></div>
        </form>
      </div>`;
    const form = $("#apForm");
    const show = (t) => {
      tab = t;
      $$("[data-ap-tab]").forEach((b) => b.classList.toggle("on", b.dataset.apTab === t));
      $$(".ap-pane").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== t));
    };
    $$("[data-ap-tab]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); show(b.dataset.apTab); }));
    form.url.addEventListener("input", () => {
      form.rname.placeholder = (form.url.value.trim().replace(/\/+$/, "").split(/[/:]/).pop() || "from the URL").replace(/\.git$/, "");
    });
    const pickedLabel = () => {
      const box = $("#apPicked");
      if (!picked) return box.classList.add("hidden");
      box.classList.remove("hidden");
      if (picked.kind === "zip") box.innerHTML = `${ICON.file}<span><b>${esc(picked.file.name)}</b> · ${(picked.file.size / 1048576).toFixed(1)} MB</span>`;
      else box.innerHTML = `${ICON.folder}<span><b>${esc(picked.name)}</b> · ${picked.files.length.toLocaleString()} files</span>`;
      form.dname.placeholder = picked.name;
    };
    $("#apFolderBtn").addEventListener("click", () => $("#apFolder").click());
    $("#apZipBtn").addEventListener("click", () => $("#apZip").click());
    $("#apFolder").addEventListener("change", (e) => {
      const all = [...e.target.files];
      if (!all.length) return;
      const files = all.filter((f) => !f.webkitRelativePath.split("/").slice(1, -1).some((d) => SKIP_DIRS.has(d)));
      picked = { kind: "folder", files, name: all[0].webkitRelativePath.split("/")[0] };
      pickedLabel();
    });
    $("#apZip").addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (!f) return;
      picked = { kind: "zip", file: f, name: f.name.replace(/\.zip$/i, "") };
      pickedLabel();
    });

    const progress = (frac, text) => {
      $("#apProgress").classList.remove("hidden");
      $("#apProgress i").style.width = `${Math.round((frac || 0) * 100)}%`;
      $("#apProgress span").textContent = text;
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#apSubmit");
      const err = $("#apError");
      err.textContent = "";
      btn.disabled = true;
      try {
        let project;
        if (tab === "repo") {
          const url = form.url.value.trim();
          if (!url) throw new Error("Enter the repository URL.");
          progress(0.15, "Cloning… this can take a minute for big repositories");
          $("#apProgress").classList.add("indeterminate");
          project = await API.cloneProject({ url, name: form.rname.value.trim(), branch: form.branch.value.trim() });
        } else {
          if (!picked) throw new Error("Choose a folder or a .zip file first.");
          const name = form.dname.value.trim() || picked.name;
          let blob = picked.file;
          if (picked.kind === "folder") {
            const JSZip = await loadJSZip();
            const zip = new JSZip();
            for (const f of picked.files) zip.file(f.webkitRelativePath, f);
            blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 3 } },
              (m) => progress(m.percent / 100 * 0.4, `Packing ${picked.files.length.toLocaleString()} files… ${Math.round(m.percent)}%`));
          }
          project = await API.uploadProject(name, blob, (f) => progress(0.4 + f * 0.6, `Uploading… ${Math.round(f * 100)}%`));
        }
        const env = { id: "env-" + uid(), name: project.name, repo: project.path, branches: project.branches, setup: "", internet: false, agents: "" };
        envs.push(env);
        write(KEY.envs, envs);
        settings.envId = env.id;
        settings.branch = env.branches[0] || "main";
        saveSettings();
        closeModal();
        toast(`Project "${project.name}" is ready`);
        render();
      } catch (ex) {
        err.textContent = ex.message;
        $("#apProgress").classList.add("hidden");
        $("#apProgress").classList.remove("indeterminate");
        btn.disabled = false;
      }
    });
    (tab === "repo" ? form.url : $("#apFolderBtn")).focus();
  }

  // ========================================================== integrations ==
  function viewIntegrations() {
    crumbs("<b>Integrations</b>");
    $("#view").innerHTML = `
      <div class="page narrow">
        <h1 class="page-title">Integrations</h1>
        <p class="page-sub">Extend Mbunie AI with MCP servers (external tools and services) and skills (reusable instructions). Enabled ones are sent to the agent with every task.</p>
        <div class="section">
          <h2 class="sec-head">MCP servers <button class="btn" data-action="new-mcp">${ICON.plus}Add server</button></h2>
          ${integ.mcp.length ? integ.mcp.map((m) => `
            <div class="field"><div class="lbl"><b>${ICON.plug} ${esc(m.name)}</b><small class="mono">${esc(m.transport)} · ${esc(m.target)}</small></div>
              <div class="inline-actions"><label class="switch"><input type="checkbox" data-mcp-toggle="${m.id}" ${m.enabled ? "checked" : ""}><span></span></label>
              <button class="icon-btn" data-mcp-del="${m.id}" title="Remove">${ICON.trash}</button></div></div>`).join("")
            : `<div class="field muted">No MCP servers yet. Add one like <code>github</code>, <code>postgres</code> or <code>filesystem</code>.</div>`}
        </div>
        <div class="section">
          <h2 class="sec-head">Skills <button class="btn" data-action="new-skill">${ICON.plus}Add skill</button></h2>
          ${integ.skills.length ? integ.skills.map((s) => `
            <div class="field"><div class="lbl"><b>${ICON.book} ${esc(s.name)}</b><small>${esc(s.description)}</small></div>
              <div class="inline-actions"><label class="switch"><input type="checkbox" data-skill-toggle="${s.id}" ${s.enabled ? "checked" : ""}><span></span></label>
              <button class="icon-btn" data-skill-edit="${s.id}" title="Edit">${ICON.edit}</button>
              <button class="icon-btn" data-skill-del="${s.id}" title="Remove">${ICON.trash}</button></div></div>`).join("")
            : `<div class="field muted">No skills yet. A skill is a named set of instructions, e.g. "Deploy to my Kali server".</div>`}
        </div>
      </div>`;
  }

  function mcpModal() {
    modal(`
      <h2>Add MCP server</h2>
      <form class="form" id="mform">
        <label>Name<input class="input" name="name" required placeholder="github"></label>
        <label>Transport<select class="select" name="transport">${opts({ stdio: "stdio (local command)", http: "HTTP (URL)" }, "stdio")}</select></label>
        <label>Command or URL<input class="input mono" name="target" required placeholder="npx -y @modelcontextprotocol/server-github"></label>
        <div class="foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary">Add</button></div>
      </form>`, (data) => {
      integ.mcp.push({ id: uid(), ...data, enabled: true });
      write(KEY.integ, integ);
      viewIntegrations();
    });
  }
  function skillModal(s) {
    const isNew = !s;
    s = s || { id: uid(), name: "", description: "", instructions: "", enabled: true };
    modal(`
      <h2>${isNew ? "Add skill" : "Edit skill"}</h2>
      <form class="form" id="mform">
        <label>Name<input class="input" name="name" required value="${esc(s.name)}" placeholder="deploy-server"></label>
        <label>When to use it<input class="input" name="description" required value="${esc(s.description)}" placeholder="When I ask to deploy the app to my server"></label>
        <label>Instructions<textarea class="textarea" name="instructions" required placeholder="1. Run the tests&#10;2. Build with npm run build&#10;3. Restart the systemd service">${esc(s.instructions)}</textarea></label>
        <div class="foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary">${isNew ? "Add" : "Save"}</button></div>
      </form>`, (data) => {
      Object.assign(s, data);
      if (isNew) integ.skills.push(s);
      write(KEY.integ, integ);
      viewIntegrations();
    });
  }

  // ============================================================== settings ===
  function viewSettings() {
    crumbs("<b>Settings</b>");
    const days = [...Array(7)].map((_, i) => {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
      const from = d.getTime(), to = from + 86400000;
      const rows = usage.filter((u) => u.at >= from && u.at < to);
      return { label: d.toLocaleDateString(undefined, { weekday: "short" }), runs: rows.length, tokens: rows.reduce((s, u) => s + u.tokens, 0) };
    });
    const max = Math.max(1, ...days.map((d) => d.tokens));
    const totalMs = usage.reduce((s, u) => s + u.ms, 0);
    const totalTok = usage.reduce((s, u) => s + u.tokens, 0);

    $("#view").innerHTML = `
      <div class="page narrow">
        <h1 class="page-title">Settings</h1>
        <p class="page-sub">${ME ? "Preferences for your account on this device." : "Everything is stored in this browser."}</p>

        <div class="section"><h2>General</h2>
          <div class="field"><div class="lbl">Notifications<small>Notify me when a task finishes or needs approval while Mbunie AI is in the background</small></div>
            <label class="switch"><input type="checkbox" data-set-bool="notify" ${settings.notify ? "checked" : ""}><span></span></label></div>
        </div>

        ${CAN_CODE ? `<div class="section"><h2>Agent defaults</h2>
          <div class="field"><div class="lbl">Model</div><select class="select" data-set="model">${opts(Object.fromEntries(API.MODELS.map((m) => [m.id, m.name])), settings.model)}</select></div>
          <div class="field"><div class="lbl">Reasoning effort<small>Higher is slower but more thorough</small></div><select class="select" data-set="effort">${opts(EFFORTS, settings.effort)}</select></div>
          <div class="field"><div class="lbl">Parallel attempts<small>Run several agents on the same task and compare versions</small></div><select class="select" data-set-num="attempts">${opts({ 1: "1x", 2: "2x", 3: "3x", 4: "4x" }, settings.attempts)}</select></div>
          <div class="field"><div class="lbl">Run location<small>Local edits your files directly; Worktree isolates each task; Cloud runs remotely</small></div><select class="select" data-set="location">${opts(LOCATIONS, settings.location)}</select></div>
          <div class="field"><div class="lbl">Permissions<small>What the agent may do without asking</small></div><select class="select" data-set="permissions">${opts(PERMS, settings.permissions)}</select></div>
          <div class="field"><div class="lbl">Web search<small>Let the agent look up documentation online</small></div>
            <label class="switch"><input type="checkbox" data-set-bool="web" ${settings.web ? "checked" : ""}><span></span></label></div>
        </div>` : ""}

        ${ME ? "" : `<div class="section"><h2>Agent connection</h2>
          <div class="field"><div class="lbl">Mode<small>Demo simulates the agent. HTTP connects to your own agent server (see api.js)</small></div>
            <select class="select" data-set="mode">${opts({ demo: "Demo", http: "HTTP" }, settings.mode)}</select></div>
          <div class="field"><div class="lbl">Endpoint</div>
            <div class="inline-actions"><input class="input mono" data-set="endpoint" value="${esc(settings.endpoint)}" style="width:260px"><button class="btn" data-action="ping">Test</button></div></div>
        </div>`}

        <div class="section"><h2>Usage</h2>
          <div class="usage-grid">
            <div><b>${tasks.length}</b><small>Tasks</small></div>
            <div><b>${usage.length}</b><small>Agent runs</small></div>
            <div><b>${totalTok > 9999 ? (totalTok / 1000).toFixed(1) + "k" : totalTok}</b><small>Tokens (est.)</small></div>
            <div><b>${dur(totalMs)}</b><small>Agent time</small></div>
          </div>
          <div class="bars">${days.map((d) => `<div class="bar" title="${d.runs} runs · ${d.tokens} tokens"><i style="height:${Math.round((d.tokens / max) * 100)}%"></i><small>${d.label}</small></div>`).join("")}</div>
        </div>

        <div class="section"><h2>Data</h2>
          <div class="field"><div class="lbl">Export<small>Download all tasks as JSON</small></div><button class="btn" data-action="export">${ICON.download}Export</button></div>
          <div class="field"><div class="lbl">Delete all tasks<small>This cannot be undone</small></div><button class="btn danger" data-action="clear-tasks">${ICON.trash}Delete</button></div>
        </div>
      </div>`;
  }

  // ============================================================= account ===
  const fmt = (n) => Number(n || 0).toLocaleString();
  const initials = (name) => (name || "M").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  async function call(path, body) {
    const r = await fetch("/api" + path, body === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && j.auth) { location.reload(); throw new Error("Please sign in again."); }
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  }

  // ---- usage limits: a 5-hour window and a weekly allowance (resets Tuesday 00:00, East Africa Time)
  const short = (n) => n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n || 0);
  const pctLeft = (b) => (b.limit ? Math.max(0, Math.round(100 - (b.used / b.limit) * 100)) : 100);
  // Reset times are shown in the service's time zone (East Africa Time), whatever the device's clock says.
  function resetText(ts, idle, tz = ME?.usage?.timezone || "Africa/Dar_es_Salaam") {
    if (!ts) return idle;
    const d = new Date(ts * 1000), now = new Date();
    const day = (x) => x.toLocaleDateString("en-CA", { timeZone: tz });
    const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });
    const zone = tz === "Africa/Dar_es_Salaam" ? " EAT" : "";
    if (day(d) === day(now)) return `Resets today at ${time}${zone}`;
    if (day(d) === day(new Date(now.getTime() + 86400000))) return `Resets tomorrow at ${time}${zone}`;
    if (d - now < 7 * 86400000) return `Resets ${d.toLocaleDateString("en-GB", { weekday: "long", timeZone: tz })} at ${time}${zone}`;
    return `Resets ${d.toLocaleDateString("en-GB", { timeZone: tz })} at ${time}${zone}`;
  }
  function usageBars(u) {
    if (!u || u.unlimited) return `<div class="usage-row"><div class="ur-top"><b>Unlimited</b><span>Superadmin</span></div></div>`;
    const bar = (label, b, idle) => {
      const left = pctLeft(b);
      return `<div class="usage-row ${left <= 15 ? "low" : ""}">
        <div class="ur-top"><b>${label}</b><span>${short(Math.max(0, b.limit - b.used))} of ${short(b.limit)} left</span></div>
        <div class="ur-bar"><i style="width:${100 - left}%"></i></div>
        <small>${esc(resetText(b.resets_at, idle))}</small></div>`;
    };
    return bar("5-hour limit", u.five_hour, "Starts with your next message") + bar("Weekly limit", u.weekly, "");
  }

  function balanceText() {
    if (!ME) return "Demo mode";
    const u = ME.usage;
    if (!u || u.unlimited) return "Superadmin · Unlimited";
    return `${u.plan} · ${Math.min(pctLeft(u.five_hour), pctLeft(u.weekly))}% left`;
  }

  function renderProfileButton() {
    $("#avatar").textContent = ME ? initials(ME.user.name) : "M";
    $("#profileName").textContent = ME ? ME.user.name : "Mbunie AI";
    $("#profileSub").textContent = balanceText();
    const u = ME?.usage;
    $("#profileSub").classList.toggle("low", !!u && !u.unlimited && Math.min(pctLeft(u.five_hour), pctLeft(u.weekly)) <= 15);
  }

  function setUsage(usage) {
    if (!ME || !usage) return;
    ME.usage = usage;
    renderProfileButton();
    if (route.name === "profile") viewProfile();
    if (!usage.unlimited && (pctLeft(usage.five_hour) === 0 || pctLeft(usage.weekly) === 0)) {
      const which = pctLeft(usage.weekly) === 0 ? usage.weekly : usage.five_hour;
      toast(`Limit reached. ${resetText(which.resets_at, "")}.`, { label: "Upgrade", fn: () => go("upgrade") });
    }
  }

  function toggleUserMenu() {
    const open = $(".user-menu");
    closeMenus();
    if (open) return;
    const item = (route, icon, label) => `<button data-m-go="${route}">${icon}${label}</button>`;
    const menu = document.createElement("div");
    menu.className = "menu user-menu";
    menu.innerHTML = `
      ${ME ? `<div class="um-head"><span class="avatar">${esc(initials(ME.user.name))}</span><div><b>${esc(ME.user.name)}</b><small>${esc(ME.user.email)}</small></div></div>
        <div class="um-usage">${usageBars(ME.usage)}</div><hr>` : ""}
      ${ME ? item("profile", ICON.user, "Profile") : ""}
      ${ME ? item("upgrade", ICON.rocket, "Upgrade plan") : ""}
      ${item("personalization", ICON.brain, "Personalization")}
      ${item("settings", ICON.gear, "Settings")}
      ${IS_ADMIN ? item("admin", ICON.shield, "Admin") + item("knowledge", ICON.book, "Knowledge") : ""}
      ${item("help", ICON.help, "Help")}
      ${ME ? `<hr><button data-action="logout">${ICON.logout}Log out</button>` : ""}`;
    $(".user-menu-wrap").appendChild(menu);
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("[data-m-go]");
      if (b) { closeMenus(); go(b.dataset.mGo); }
    });
  }

  async function logout() {
    closeMenus();
    try { await call("/auth/logout", {}); } catch { /* the session may already be gone */ }
    location.reload();
  }

  function viewProfile() {
    crumbs("<b>Profile</b>");
    const u = ME.user;
    $("#view").innerHTML = `
      <div class="page narrow">
        <div class="profile-hero"><span class="avatar xl">${esc(initials(u.name))}</span>
          <div><h1 class="page-title">${esc(u.name)}</h1><p class="page-sub">${esc(u.email)} · ${u.role === "superadmin" ? '<span class="badge running">Superadmin</span>' : "Member"}</p></div></div>
        <div class="section"><h2>Usage limits</h2>
          <div class="field"><div class="lbl">Plan<small>Every reply uses tokens: the words you send plus the words the model writes</small></div>
            <b>${esc(ME.usage?.plan || "")}</b></div>
          <div class="field col usage-field">${usageBars(ME.usage)}</div>
          ${ME.usage?.unlimited ? "" : `<div class="field"><div class="lbl">Need more?<small>The 5-hour limit starts with your first message; the weekly limit resets every Tuesday at 00:00 (EAT)</small></div><button class="btn primary" data-m-go-page="upgrade">${ICON.rocket}Upgrade plan</button></div>`}
        </div>
        <div class="section"><h2>Account</h2>
          <form class="field" id="nameForm"><div class="lbl">Name</div>
            <div class="inline-actions"><input class="input" name="name" value="${esc(u.name)}" maxlength="80" required><button class="btn">Save</button></div></form>
          <div class="field"><div class="lbl">Email</div><span>${esc(u.email)}</span></div>
          <div class="field"><div class="lbl">Member since</div><span>${new Date(u.created * 1000).toLocaleDateString()}</span></div>
        </div>
        <div class="section"><h2>Password</h2>
          <form class="field col" id="pwForm">
            <div class="row2"><input class="input" type="password" name="current" placeholder="Current password" autocomplete="current-password" required>
            <input class="input" type="password" name="new" placeholder="New password (8+ characters)" autocomplete="new-password" minlength="8" required></div>
            <div><button class="btn">Change password</button></div></form>
        </div>
        <div class="section"><div class="field"><div class="lbl">Sign out of Mbunie AI on this device</div><button class="btn danger" data-action="logout">${ICON.logout}Log out</button></div></div>
      </div>`;
    $("#nameForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { ME = await call("/auth/profile", { name: e.target.name.value }); toast("Name saved"); renderProfileButton(); viewProfile(); }
      catch (err) { toast(err.message); }
    });
    $("#pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      try { await call("/auth/password", { current: e.target.current.value, new: e.target.new.value }); e.target.reset(); toast("Password changed"); }
      catch (err) { toast(err.message); }
    });
  }

  async function viewUpgrade() {
    crumbs("<b>Upgrade plan</b>");
    $("#view").innerHTML = `<div class="page narrow"><h1 class="page-title">Upgrade plan</h1><p class="page-sub">Loading plans…</p></div>`;
    let info;
    try { info = await call("/plans"); } catch (err) { return toast(err.message); }
    const unlimited = !!ME.usage?.unlimited;
    const current = ME.usage?.plan_id;
    $("#view").innerHTML = `
      <div class="page">
        <h1 class="page-title">Upgrade plan</h1>
        <p class="page-sub">${unlimited ? "You have unlimited use." : `You are on the <b>${esc(ME.usage.plan)}</b> plan.`} Each plan gives tokens every 5 hours and every week (the week resets on Tuesday). Choose a plan and we will get in touch to activate it.</p>
        <div class="plans">${info.plans.map((p) => `
          <div class="plan ${p.id === "pro" ? "featured" : ""}">
            ${p.id === current ? '<span class="plan-tag">Current plan</span>' : p.id === "pro" ? '<span class="plan-tag">Popular</span>' : ""}
            <h3>${esc(p.name)}</h3><div class="price">${esc(p.price)}</div>
            <div class="plan-tokens">${short(p.five_hour)} / 5 hours · ${short(p.weekly)} / week</div>
            <ul>${(p.features || []).map((f) => `<li>${ICON.check}${esc(f)}</li>`).join("")}</ul>
            ${p.id === current || p.id === "free" ? `<button class="btn" disabled>${p.id === current ? "Current plan" : "Included"}</button>`
              : info.email_enabled ? `<button class="btn primary" data-upgrade="${esc(p.name)}">Request ${esc(p.name)}</button>`
              : `<a class="btn primary" href="mailto:${esc(info.support_email)}?subject=${encodeURIComponent("Upgrade to " + p.name)}">Contact us</a>`}
          </div>`).join("")}</div>
        <p class="muted center">Questions? Email <a href="mailto:${esc(info.support_email)}">${esc(info.support_email)}</a></p>
      </div>`;
  }

  function viewPersonalization() {
    crumbs("<b>Personalization</b>");
    $("#view").innerHTML = `
      <div class="page narrow">
        <h1 class="page-title">Personalization</h1>
        <p class="page-sub">How Mbunie AI looks and how it answers you.</p>
        <div class="section"><h2>Appearance</h2>
          <div class="field"><div class="lbl">Theme<small>You can also switch with the button at the top right</small></div>
            <div class="seg">${["system", "light", "dark"].map((t) => `<button class="${settings.theme === t ? "on" : ""}" data-theme-set="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}</div></div>
        </div>
        <div class="section"><h2>Custom instructions</h2>
          <div class="field col"><div class="lbl">What should Mbunie AI know about how you like answers?<small>Used in every chat and task</small></div>
            <textarea class="textarea" data-set="instructions" placeholder="Reply in Swahili. Keep answers short. I am a web developer.">${esc(settings.instructions)}</textarea></div>
        </div>
        <div class="section"><h2>Memory</h2>
          <div class="field col"><div class="lbl">Facts Mbunie AI remembers about you</div>
            <ul class="memory">${settings.memory.map((m, i) => `<li><span>${esc(m)}</span><button class="icon-btn" data-mem-del="${i}" title="Forget">${ICON.x}</button></li>`).join("") || '<li class="muted">Nothing remembered yet</li>'}</ul>
            <form class="mem-add" id="memForm"><input class="input" id="memInput" placeholder="e.g. I live in Dar es Salaam"><button class="btn">Remember</button></form></div>
        </div>
      </div>`;
    $("#memForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const v = $("#memInput").value.trim();
      if (!v) return;
      settings.memory.push(v);
      saveSettings();
      viewPersonalization();
    });
  }

  function viewHelp() {
    crumbs("<b>Help</b>");
    const faq = [
      ["What are Nova, Baju and Gao?", "Mbunie AI's models. Nova is for everyday chat and coding, Baju is for code, and Gao is for research. Pick one in the model menu under the message box."],
      ["What are tokens?", "Tokens measure how much text the model reads and writes. Each reply uses some. Your balance is shown in the menu at the bottom left."],
      ["Why is a reply slow?", "The models run on Mbunie AI's own computer. A reply can take one to two minutes when the computer is busy."],
      ["Can it make mistakes?", "Yes. Check important facts, numbers and code before you rely on them."],
    ];
    $("#view").innerHTML = `
      <div class="page narrow">
        <h1 class="page-title">Help</h1>
        <p class="page-sub">Answers to common questions, and how to reach us.</p>
        <div class="section"><h2>Questions</h2>
          ${faq.map(([q, a]) => `<details class="faq"><summary>${esc(q)}${ICON.chev}</summary><p>${esc(a)}</p></details>`).join("")}
        </div>
        <div class="section"><h2>Get help</h2>
          <div class="field"><div class="lbl">Email support<small>We usually reply within one working day</small></div><a class="btn" href="mailto:support@mt.co.tz">${ICON.mail}support@mt.co.tz</a></div>
          <div class="field"><div class="lbl">Keyboard shortcuts</div><button class="btn" data-action="shortcuts">${ICON.keyboard}Show</button></div>
        </div>
        <div class="section"><h2>About</h2>
          <div class="about-head"><img src="assets/logo-mark.png" alt=""><div><b>${esc(about.name)}</b><small>Models: ${esc((about.models || []).map((m) => m.name).join(", "))}</small></div></div>
          <div class="field"><div class="lbl">Owner</div><b>${esc(about.owner)}</b></div>
          <div class="field"><div class="lbl">Developer</div><span><b>${esc(about.developer)}</b> <span class="muted">· under ${esc(about.owner)}</span></span></div>
          ${(about.models || []).map((m) => `<div class="field"><div class="lbl">${esc(m.name)}<small>${esc(m.role)}</small></div>${m.name === about.default ? '<span class="badge running">Default</span>' : '<span class="muted">Runs locally</span>'}</div>`).join("")}
        </div>
      </div>`;
  }

  let adminQuery = "";
  let adminPlans = [];
  async function viewAdmin() {
    crumbs("<b>Admin</b>");
    let data;
    try { [data, adminPlans] = await Promise.all([call("/admin/users"), call("/plans").then((j) => j.plans)]); }
    catch (err) { return toast(err.message); }
    const st = data.stats;
    const users = data.users.filter((u) => !adminQuery || (u.email + " " + u.name).toLowerCase().includes(adminQuery));
    $("#view").innerHTML = `
      <div class="page wide">
        <div class="page-head"><div><h1 class="page-title">Admin</h1><p class="page-sub">People, tokens and usage. Superadmins: ${esc(st.superadmins.join(", "))}</p></div>
          <input class="input" id="adminSearch" placeholder="Search people" value="${esc(adminQuery)}"></div>
        <div class="stat-cards">
          <div><small>People</small><b>${fmt(st.users)}</b></div>
          <div><small>Active today</small><b>${fmt(st.active_today)}</b></div>
          <div><small>Tokens today</small><b>${fmt(st.tokens_today)}</b></div>
          <div><small>Tokens all time</small><b>${fmt(st.tokens_total)}</b></div>
        </div>
        <div class="table-wrap"><table class="admin-table">
          <thead><tr><th>Person</th><th>Role</th><th>Plan</th><th>5-hour</th><th>Weekly</th><th>Last sign-in</th><th>Status</th><th></th></tr></thead>
          <tbody>${users.map((u) => `<tr class="${u.disabled ? "off" : ""}">
            <td><div class="who"><span class="avatar">${esc(initials(u.name))}</span><div><b>${esc(u.name)}</b><small>${esc(u.email)}</small></div></div></td>
            <td data-label="Role">${u.role === "superadmin" ? '<span class="badge running">Superadmin</span>' : "Member"}</td>
            <td data-label="Plan">${esc(u.usage.plan)}</td>
            <td data-label="5-hour">${u.usage.unlimited ? "∞" : `<span class="mini-usage"><i style="width:${100 - pctLeft(u.usage.five_hour)}%"></i></span>${short(u.usage.five_hour.used)} / ${short(u.usage.five_hour.limit)}`}</td>
            <td data-label="Weekly">${u.usage.unlimited ? "∞" : `<span class="mini-usage"><i style="width:${100 - pctLeft(u.usage.weekly)}%"></i></span>${short(u.usage.weekly.used)} / ${short(u.usage.weekly.limit)}`}</td>
            <td data-label="Last sign-in">${u.last_login ? ago(u.last_login * 1000) : '<span class="muted">never</span>'}</td>
            <td data-label="Status">${u.disabled ? '<span class="badge error">Disabled</span>' : u.verified ? '<span class="muted">Active</span>' : '<span class="badge">Unconfirmed</span>'}</td>
            <td class="actions-cell">${u.role === "superadmin" ? "" : `
              <button class="btn" data-adm="limits" data-id="${u.id}">${ICON.gear}Limits</button>
              <button class="icon-btn" data-adm="more" data-id="${u.id}" title="More">${ICON.down}</button>`}</td>
          </tr>`).join("") || '<tr><td colspan="8" class="muted center">No people found</td></tr>'}</tbody>
        </table></div>
      </div>`;
    const search = $("#adminSearch");
    search.addEventListener("input", () => { adminQuery = search.value.trim().toLowerCase(); clearTimeout(viewAdmin.t); viewAdmin.t = setTimeout(viewAdmin, 250); });
    if (adminQuery) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
    $("#view").onclick = (e) => adminAction(e, data.users);
  }

  // ============================================================ knowledge ===
  // What Nova, Baju and Gao have learned: pages read during web searches, and data added here.
  let kbQuery = "";
  async function viewKnowledge() {
    crumbs("<b>Knowledge</b>");
    let data;
    try { data = await call("/admin/knowledge" + (kbQuery ? "?q=" + encodeURIComponent(kbQuery) : "")); } catch (err) { return toast(err.message); }
    const kind = { wikipedia: "Wikipedia", web: "Web", page: "Page", note: "Your text", news: "News", auto: "Web", site: "Website" };
    $("#view").innerHTML = `
      <div class="page wide">
        <div class="page-head"><div><h1 class="page-title">Knowledge</h1>
          <p class="page-sub">Data Nova, Baju and Gao use to answer, even without internet. It grows by itself when people search the web${data.auto_learn ? "" : " (automatic learning is off)"}, and you can add your own here.</p></div></div>
        <div class="stat-cards">
          <div><small>Sources</small><b>${fmt(data.stats.documents)}</b></div>
          <div><small>Passages</small><b>${fmt(data.stats.passages)}</b></div>
          <div><small>Text</small><b>${short(data.stats.characters)} chars</b></div>
          <div><small>Web search</small><b>${data.brave ? "Whole web" : "Wikipedia + news"}</b></div>
        </div>
        <div class="section kb-add"><h2>Add data</h2>
          <div class="seg wide">
            <button class="on" data-kb-tab="site">${ICON.layers}Whole website</button>
            <button data-kb-tab="url">${ICON.globe}One page</button>
            <button data-kb-tab="topic">${ICON.review}Learn a topic</button>
            <button data-kb-tab="text">${ICON.edit}Your own text</button>
          </div>
          <form class="form kb-form" id="kbForm">
            <div data-kb-pane="site">
              <div class="row2"><label>Website<input class="input" name="site" placeholder="https://mt.co.tz" autocomplete="off"></label>
                <label>Company or site name<input class="input" name="sname" placeholder="e.g. Mbunietech"></label></div>
              <label>Pages to read (at most)<input class="input" name="pages" type="number" min="1" max="300" value="80"></label>
              <p class="hint">Reads every page of the site it can reach (respecting robots.txt), keeps prices, contacts and services, and replaces what was stored before for that site. It can take a few minutes.</p></div>
            <div data-kb-pane="url" class="hidden"><label>Web page<input class="input" name="url" placeholder="https://example.com/article" autocomplete="off"></label></div>
            <div data-kb-pane="topic" class="hidden"><label>Topic<input class="input" name="topic" placeholder="e.g. Tanzania tourism 2026" autocomplete="off"></label>
              <p class="hint">Mbunie AI searches the web and reads the best pages about it.</p></div>
            <div data-kb-pane="text" class="hidden">
              <label>Title<input class="input" name="title" placeholder="e.g. Mbunietech services and prices"></label>
              <label>Text<textarea class="textarea" name="text" rows="6" placeholder="Paste facts, prices, policies, FAQs…"></textarea></label>
              <div class="inline-actions"><button type="button" class="btn" id="kbFileBtn">${ICON.file}Load a .txt or .md file</button>
                <input type="file" id="kbFile" accept=".txt,.md,.csv,.json,text/plain" hidden></div></div>
            <div class="auth-msg error" id="kbError"></div>
            <div class="foot"><button class="btn primary" id="kbSubmit">${ICON.plus}Add to knowledge</button></div>
          </form>
        </div>
        <div class="page-head kb-list-head"><h2 class="sub-title">Learned so far</h2><input class="input" id="kbSearch" placeholder="Search knowledge" value="${esc(kbQuery)}"></div>
        <div class="table-wrap"><table class="admin-table kb-table">
          <thead><tr><th>Source</th><th>Type</th><th>Added</th><th>By</th><th></th></tr></thead>
          <tbody>${data.docs.map((d) => `<tr>
            <td><div class="kb-title"><b>${esc(d.title)}</b>${/^https?:/.test(d.url) ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70))}</a>` : ""}</div></td>
            <td data-label="Type"><span class="badge">${esc(kind[d.kind] || d.kind)}</span></td>
            <td data-label="Added">${ago(d.added * 1000)}</td>
            <td data-label="By">${esc(d.added_by === "auto" ? "Web search" : d.added_by)}</td>
            <td class="actions-cell"><button class="icon-btn" data-kb-del="${d.id}" title="Forget">${ICON.trash}</button></td></tr>`).join("")
            || '<tr><td colspan="5" class="muted center">Nothing learned yet. Turn on Search in Chat, or add data above.</td></tr>'}</tbody>
        </table></div>
      </div>`;
    let tab = "site";
    $$("[data-kb-tab]").forEach((b) => b.addEventListener("click", () => {
      tab = b.dataset.kbTab;
      $$("[data-kb-tab]").forEach((x) => x.classList.toggle("on", x === b));
      $$("[data-kb-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.kbPane !== tab));
    }));
    $("#kbFileBtn").addEventListener("click", () => $("#kbFile").click());
    $("#kbFile").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 2 * 1048576) return toast("That file is larger than 2 MB.");
      const form = $("#kbForm");
      form.text.value = await f.text();
      if (!form.title.value) form.title.value = f.name.replace(/\.\w+$/, "");
    });
    $("#kbForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target, btn = $("#kbSubmit"), err = $("#kbError");
      const body = tab === "site" ? { site: f.site.value, name: f.sname.value, pages: +f.pages.value || 80 }
        : tab === "url" ? { url: f.url.value } : tab === "topic" ? { topic: f.topic.value } : { title: f.title.value, text: f.text.value };
      err.textContent = "";
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span>${tab === "text" ? "Saving…" : tab === "site" ? "Reading the website… (a few minutes)" : "Reading…"}`;
      try {
        const r = await call("/admin/knowledge/learn", body);
        toast(`Learned ${r.learned.length} source${r.learned.length === 1 ? "" : "s"} (${r.learned.reduce((n, x) => n + x.passages, 0)} passages)`);
        viewKnowledge();
      } catch (ex) {
        err.textContent = ex.message;
        btn.disabled = false;
        btn.innerHTML = `${ICON.plus}Add to knowledge`;
      }
    });
    const search = $("#kbSearch");
    search.addEventListener("input", () => { kbQuery = search.value.trim(); clearTimeout(viewKnowledge.t); viewKnowledge.t = setTimeout(viewKnowledge, 300); });
    if (kbQuery) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
    $("#view").onclick = async (ev) => {
      const b = ev.target.closest("[data-kb-del]");
      if (!b || !confirm("Forget this source? Answers will no longer use it.")) return;
      try { await call("/admin/knowledge/delete", { id: +b.dataset.kbDel }); toast("Forgotten"); viewKnowledge(); } catch (err) { toast(err.message); }
    };
  }

  function adminAction(e, users) {
    const b = e.target.closest("[data-adm]");
    if (!b) return;
    const u = users.find((x) => x.id === +b.dataset.id);
    if (b.dataset.adm === "limits") {
      const plans = adminPlans;
      return modal(`
        <h2>Limits for ${esc(u.name)}</h2>
        <form class="form" id="mform">
          <div class="limits-now">${usageBars(u.usage)}</div>
          <label>Plan<select class="select" name="plan">${plans.map((p) => `<option value="${esc(p.id)}" ${p.id === u.usage.plan_id ? "selected" : ""}>${esc(p.name)} · ${short(p.five_hour)} / 5h · ${short(p.weekly)} / week</option>`).join("")}</select></label>
          <div class="row2">
            <label>Custom 5-hour limit<input class="input" name="five" type="number" min="0" step="1000" placeholder="plan default" value="${u.five_hour_limit || ""}"></label>
            <label>Custom weekly limit<input class="input" name="week" type="number" min="0" step="1000" placeholder="plan default" value="${u.weekly_limit || ""}"></label>
          </div>
          <label class="inline"><span class="switch"><input type="checkbox" name="reset"><span></span></span>Reset usage now (gives back the full 5-hour and weekly limits)</label>
          <div class="foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button class="btn primary">Save</button></div>
        </form>`, async (d, form) => {
        try {
          await call("/admin/user", { id: u.id, plan: d.plan, five_hour_limit: +d.five || 0, weekly_limit: +d.week || 0, reset_usage: form.reset.checked });
          toast("Limits updated"); viewAdmin();
        } catch (err) { toast(err.message); }
      });
    }
    if (b.dataset.adm === "more") {
      closeMenus();
      const menu = document.createElement("div");
      menu.className = "menu";
      menu.innerHTML = `
        <button data-do="toggle">${u.disabled ? ICON.check + "Enable account" : ICON.x + "Disable account"}</button>
        <button data-do="reset">${ICON.retry}Reset password</button>
        <hr><button data-do="delete" class="danger-item">${ICON.trash}Delete account</button>`;
      b.parentElement.style.position = "relative";
      b.parentElement.appendChild(menu);
      menu.addEventListener("click", async (ev) => {
        const d = ev.target.closest("[data-do]")?.dataset.do;
        if (!d) return;
        closeMenus();
        try {
          if (d === "toggle") { await call("/admin/user", { id: u.id, disabled: !u.disabled }); toast(u.disabled ? "Account enabled" : "Account disabled"); }
          if (d === "reset") {
            const r = await call("/admin/reset-password", { id: u.id });
            $("#modalRoot").innerHTML = `<div class="modal"><h2>New password for ${esc(u.name)}</h2>
              <p class="muted">Give this temporary password to ${esc(u.email)}. They can change it in Profile.</p>
              <pre class="temp-pw">${esc(r.password)}</pre>
              <div class="foot"><button class="btn" data-copy-text="${esc(r.password)}">${ICON.copy}Copy</button><button class="btn primary" data-action="close-modal">Done</button></div></div>`;
          }
          if (d === "delete") {
            if (!confirm(`Delete ${u.email} and all their usage? This cannot be undone.`)) return;
            await call("/admin/delete", { id: u.id }); toast("Account deleted");
          }
          viewAdmin();
        } catch (err) { toast(err.message); }
      });
    }
  }

  // ================================================================= modal ===
  function modal(html, onSubmit) {
    $("#modalRoot").innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    const form = $("#mform");
    form.querySelector("input,textarea,select")?.focus();
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      onSubmit(data, form);
      closeModal();
    });
  }
  const closeModal = () => { $("#modalRoot").innerHTML = ""; };

  // ================================================================= theme ===
  function applyTheme() {
    const dark = settings.theme === "dark" || (settings.theme === "system" && !matchMedia("(prefers-color-scheme: light)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("#themeBtn").title = dark ? "Switch to light" : "Switch to dark";
    try { localStorage.setItem("bajuun.theme", settings.theme); } catch { /* ignore */ }
  }

  // ================================================================== chat ===
  // Plain conversation like ChatGPT: no tools, no project, just the model.
  const chatRuns = new Map(); // chat id -> cancel()
  let chatEditing = null; // { chat, i, text }
  const CHAT_SUGGESTIONS = [
    ["Explain a concept", "Explain how the internet works in simple terms"],
    ["Write something", "Write a short professional email asking for a meeting next week"],
    ["Brainstorm", "Give me 10 business ideas I can start in Tanzania with little capital"],
    ["Learn a skill", "Create a 4-week plan to learn Python from zero"],
  ];

  // The chat model is chosen separately from the coding model; fall back while the server list loads.
  const chatModel = () => (API.MODELS.some((m) => m.id === settings.chatModel) ? settings.chatModel : settings.model);

  function viewChat() {
    const c = route.id ? chatById(route.id) : null;
    crumbs(c ? `<b class="rename" data-action="rename-chat" title="Click to rename">${esc(c.title)}</b>` : "<b>New chat</b>");
    const models = Object.fromEntries(API.MODELS.map((m) => [m.id, m.name]));
    $("#view").innerHTML = `
      <div class="chat ${c ? "" : "is-empty"}">
        <div class="chat-scroll" id="chatScroll"><div class="chat-col" id="chatThread"></div></div>
        <button class="jump hidden" id="chatJump">${ICON.down}Jump to latest</button>
        <div class="chat-dock">
          ${c ? "" : `<div class="chat-hero"><span class="logo">${LOGO}</span><h1>How can I help you today?</h1></div>`}
          <form class="composer chatbox" id="chatForm">
            <div class="attachments" id="attachments"></div>
            <textarea id="chatInput" rows="1" placeholder="Message Mbunie AI"></textarea>
            <div class="composer-bar">
              <div class="pills"><label class="pill" title="Model">${ICON.spark}<select id="chatModel">${opts(models, chatModel())}</select></label>
                ${API.mode === "http" ? `<button type="button" class="pill toggle ${settings.chatWeb !== false ? "on" : ""}" data-action="toggle-chat-web" title="Search the web for up-to-date information">${ICON.globe}Search</button>` : ""}</div>
              <div class="actions">
                <button type="button" class="icon-btn" data-action="attach" title="Attach images">${ICON.clip}</button>
                <button type="button" class="btn round stop-btn hidden" id="chatStop" title="Stop (Esc)">${ICON.stop}</button>
                <button type="submit" class="btn primary round" id="chatSend" title="Send">${ICON.send}</button>
              </div>
            </div>
          </form>
          <input type="file" id="fileInput" accept="image/*" multiple hidden>
          ${c ? `<div class="chat-foot">Mbunie AI can make mistakes. Check important information.</div>`
            : `<div class="chat-suggest">${CHAT_SUGGESTIONS.map(([t, q]) => `<button data-chat-suggest="${esc(q)}"><b>${esc(t)}</b><span>${esc(q)}</span></button>`).join("")}</div>`}
        </div>
      </div>`;
    const input = $("#chatInput");
    autosizeBind(input, () => $("#chatForm").requestSubmit(), { plain: true });
    $("#chatForm").addEventListener("submit", (e) => { e.preventDefault(); sendChat(); });
    $("#chatStop").addEventListener("click", () => stopChat(chatById(route.id)));
    $("#chatModel").addEventListener("change", (e) => { settings.chatModel = e.target.value; saveSettings(); });
    enhanceModelSelect($("#chatModel"));
    const sc = $("#chatScroll");
    sc.addEventListener("scroll", () => $("#chatJump").classList.toggle("hidden", sc.scrollHeight - sc.scrollTop - sc.clientHeight < 200));
    $("#chatJump").addEventListener("click", () => sc.scrollTo({ top: sc.scrollHeight, behavior: "smooth" }));
    renderAttachments();
    updateChat(true);
    input.focus();
  }

  function chatMsgHtml(c, m, i) {
    const imgs = (m.images || []).map((im) => `<img src="${im.url}" alt="${esc(im.name || "image")}">`).join("");
    if (m.role === "user") {
      if (chatEditing && chatEditing.chat === c.id && chatEditing.i === i) {
        return `<div class="cmsg user"><div class="edit-box"><textarea id="chatEditInput" rows="3">${esc(chatEditing.text)}</textarea>
          <div class="edit-actions"><button class="btn" data-chat-edit-cancel>Cancel</button><button class="btn primary" data-chat-edit-save>Send</button></div></div></div>`;
      }
      return `<div class="cmsg user">${imgs ? `<div class="msg-images">${imgs}</div>` : ""}
        <div class="bubble-wrap"><button class="edit-btn" data-chat-edit="${i}" title="Edit message">${ICON.edit}</button><div class="bubble">${esc(m.content)}</div></div></div>`;
    }
    const live = m.streaming;
    const last = i === c.messages.length - 1;
    const body = !m.content && live
      ? (m.status ? `<div class="search-status">${ICON.globe}<span class="shimmer">${esc(m.status)}…</span></div>`
        : `<div class="thinking"><span></span><span></span><span></span></div>`)
      : `<div class="md ${live ? "caret" : ""}">${md(m.content)}</div>`;
    const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "your knowledge"; } };
    const sources = m.sources?.length ? `<div class="sources">${m.sources.map((x) => {
      const label = x.kind === "memory" ? "Knowledge" : x.kind === "note" ? "Note" : host(x.url);
      const inner = `<span class="sn">${x.n}</span><span class="st">${esc(x.title)}</span><span class="sh">${esc(label)}</span>`;
      return x.url && /^https?:/.test(x.url) ? `<a class="source" href="${esc(x.url)}" target="_blank" rel="noopener">${inner}</a>` : `<span class="source">${inner}</span>`;
    }).join("")}</div>` : "";
    return `<div class="cmsg bot"><span class="logo sm">${LOGO}</span><div class="cbody">${body}${!live || m.content ? sources : ""}
      ${m.error ? `<div class="error-text">${ICON.warn} ${esc(m.error)}</div>` : ""}
      ${!live ? `<div class="msg-actions">
        ${m.content ? `<button data-chat-copy="${i}" title="Copy">${ICON.copy}</button>` : ""}
        ${last ? `<button data-chat-regen title="Regenerate">${ICON.retry}</button>` : ""}
        ${m.model ? (() => { const mm = API.MODELS.find((x) => x.id === m.model) || { id: m.model, name: m.model.replace(/^\w+:/, "") };
          return `<span class="model-tag">${modelAvatar(mm, "xs")}${esc(mm.name)}</span>`; })() : ""}</div>` : ""}
    </div></div>`;
  }

  function updateChat(full) {
    const box = $("#chatThread");
    if (!box) return;
    const c = route.id ? chatById(route.id) : null;
    const sc = $("#chatScroll");
    const nearBottom = full || sc.scrollHeight - sc.scrollTop - sc.clientHeight < 160;
    box.innerHTML = c ? c.messages.map((m, i) => chatMsgHtml(c, m, i)).join("") : "";
    enhanceCode(box);
    const ed = $("#chatEditInput");
    if (ed && document.activeElement !== ed) { ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length); }
    if (nearBottom && !ed) sc.scrollTop = sc.scrollHeight;
    const busy = !!(c && chatRuns.has(c.id));
    $("#chatStop").classList.toggle("hidden", !busy);
    $("#chatSend").classList.toggle("hidden", busy);
  }

  function sendChat() {
    const input = $("#chatInput");
    const text = input.value.trim();
    if (!text && !draftImages.length) return;
    let c = route.id ? chatById(route.id) : null;
    if (c && chatRuns.has(c.id)) return toast("Wait for the reply to finish, or press Stop");
    const images = draftImages;
    draftImages = [];
    input.value = "";
    input.dispatchEvent(new Event("input"));
    if (!c) {
      c = { id: uid(), title: (text || "Image").split("\n")[0].slice(0, 60), created: Date.now(), updated: Date.now(), messages: [] };
      chats.unshift(c);
      c.messages.push({ role: "user", content: text, images });
      startReply(c);
      go(`chat/${c.id}`);
      return;
    }
    c.messages.push({ role: "user", content: text, images });
    startReply(c);
  }

  function startReply(c) {
    const m = { role: "assistant", content: "", model: chatModel(), streaming: true };
    const history = c.messages.map(({ role, content, images }) => ({ role, content, images: (images || []).map((im) => im.url) }));
    c.messages.push(m);
    c.updated = Date.now();
    saveChats();
    const started = Date.now();
    const finish = (error) => {
      if (!chatRuns.has(c.id)) return;
      chatRuns.delete(c.id);
      delete m.streaming;
      if (error) m.error = error;
      c.updated = Date.now();
      usage.push({ at: Date.now(), kind: "chat", ms: Date.now() - started, tokens: Math.round(m.content.length / 4) });
      write(KEY.usage, usage.slice(-2000));
      saveChats();
      paint();
    };
    const cancel = API.chat({ model: m.model, messages: history, instructions: settings.instructions, memory: settings.memory,
      web: settings.chatWeb !== false }, {
      status: (e) => { m.status = e.text; paint(); },
      sources: (e) => { m.sources = e.items; m.status = ""; paint(); },
      token: (e) => { m.content += e.text; m.status = ""; paint(); },
      usage: (e) => setUsage(e.usage),
      done: () => finish(),
      error: (e) => finish(e.text),
    });
    chatRuns.set(c.id, cancel);
    paint();
  }

  function stopChat(c) {
    const cancel = c && chatRuns.get(c.id);
    if (!cancel) return;
    cancel();
    const m = c.messages[c.messages.length - 1];
    chatRuns.delete(c.id);
    delete m.streaming;
    if (!m.content) m.error = "Stopped";
    saveChats();
    paint();
  }

  function regenerate(c) {
    if (!c || chatRuns.has(c.id)) return;
    if (c.messages[c.messages.length - 1]?.role === "assistant") c.messages.pop();
    startReply(c);
  }

  function saveChatEdit() {
    const c = chatById(chatEditing.chat);
    const text = chatEditing.text.trim();
    if (!c || !text) return;
    const old = c.messages[chatEditing.i];
    c.messages.splice(chatEditing.i);
    chatEditing = null;
    c.messages.push({ role: "user", content: text, images: old.images });
    startReply(c);
  }

  function deleteChat(id) {
    const i = chats.findIndex((c) => c.id === id);
    if (i < 0) return;
    const [c] = chats.splice(i, 1);
    chatRuns.get(id)?.();
    chatRuns.delete(id);
    saveChats();
    toast("Chat deleted", { label: "Undo", fn: () => { chats.splice(i, 0, c); saveChats(); renderSidebar(); } });
    if (route.id === id) go("chat"); else renderSidebar();
  }

  // ============================================================ task tools ===
  let editing = null; // { task, turn, text }
  let renaming = false;

  function archiveTask(t, leave) {
    t.archived = !t.archived;
    saveTasks();
    if (t.archived) {
      toast("Task archived", { label: "Undo", fn: () => { t.archived = false; saveTasks(); paint(); if (leave) go(`task/${t.id}`); } });
      if (leave) go("code"); else paint();
    } else { toast("Task restored"); paint(); }
  }

  function saveEdit() {
    const t = byId(editing.task);
    const text = editing.text.trim();
    if (!t || !text) return;
    const v = t.versions[t.sel || 0];
    const old = v.turns[editing.turn];
    v.turns.splice(editing.turn);
    editing = null;
    runTurn(t, t.sel || 0, text, old.kind, old.images);
  }

  function startRename(t, save = saveTasks, refresh = updateTask) {
    renaming = true;
    const b = $("#crumbs .rename");
    const input = Object.assign(document.createElement("input"), { className: "rename-input", value: t.title });
    b.replaceWith(input);
    input.focus();
    input.select();
    const done = (ok) => {
      if (!renaming) return;
      renaming = false;
      if (ok && input.value.trim()) { t.title = input.value.trim().slice(0, 120); save(); }
      paint();
      refresh();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") done(true);
      if (e.key === "Escape") { e.stopPropagation(); done(false); }
    });
    input.addEventListener("blur", () => done(true));
  }

  function toggleSidebar() {
    if (matchMedia("(max-width: 760px)").matches) { $("#app").classList.toggle("nav-open"); return; }
    settings.sidebar = settings.sidebar === false;
    saveSettings();
    $("#app").classList.toggle("sb-collapsed", settings.sidebar === false);
  }
  function toggleInspector() {
    const split = $(".task-split");
    if (!split) return;
    const hide = !split.classList.contains("no-inspector");
    split.classList.toggle("no-inspector", hide);
    settings.inspector = !hide;
    saveSettings();
  }

  function bindResizer() {
    const handle = $("#resizer");
    const split = $(".task-split");
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      split.classList.add("resizing");
      const box = split.getBoundingClientRect();
      const move = (ev) => {
        const pct = Math.min(75, Math.max(28, ((ev.clientX - box.left) / box.width) * 100));
        split.style.setProperty("--left", pct.toFixed(1) + "%");
        settings.split = +pct.toFixed(1);
      };
      const up = () => {
        split.classList.remove("resizing");
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        saveSettings();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
    handle.addEventListener("dblclick", () => { settings.split = 48; split.style.setProperty("--left", "48%"); saveSettings(); });
  }

  // ===================================================== slash and @ menus ===
  function knownFiles() {
    const set = new Set(["src/App.jsx", "src/main.jsx", "src/index.css", "package.json", "README.md", "tests/app.test.jsx", "AGENTS.md"]);
    for (const t of tasks) for (const v of t.versions) for (const tu of v.turns) for (const d of tu.diffs || []) set.add(d.path);
    return [...set].sort();
  }

  function slashCommands() {
    const sync = () => {
      for (const [id, key] of [["optAttempts", "attempts"], ["optEffort", "effort"], ["optModel", "model"], ["optPerm", "permissions"]]) {
        const el = $("#" + id);
        if (el) el.value = settings[key];
      }
      $("[data-action=toggle-web]")?.classList.toggle("on", settings.web);
    };
    const set = (k, v, msg) => () => { settings[k] = v; saveSettings(); sync(); toast(msg); };
    const list = [
      { name: "goal", desc: "Toggle Goal mode with success criteria", icon: ICON.target, when: () => !!$("[data-action=toggle-goal]"), run: () => $("[data-action=toggle-goal]").click() },
      { name: "web", desc: "Toggle web search", icon: ICON.globe, run: () => { settings.web = !settings.web; saveSettings(); sync(); toast(`Web search ${settings.web ? "on" : "off"}`); } },
      ...[1, 2, 3, 4].map((n) => ({ name: `attempts ${n}`, desc: `Run ${n} agent${n > 1 ? "s" : ""} in parallel`, icon: ICON.layers, when: () => !!$("#optAttempts"), run: set("attempts", n, `${n}x attempts`) })),
      ...Object.entries(EFFORTS).map(([k, l]) => ({ name: `effort ${k}`, desc: `${l} reasoning effort`, icon: ICON.brain, run: set("effort", k, `Reasoning effort: ${l}`) })),
      ...API.MODELS.map((m) => ({ name: `model ${m.id}`, desc: `Use ${m.name}`, icon: ICON.spark, run: set("model", m.id, `Model: ${m.name}`) })),
      ...Object.entries(PERMS).map(([k, l]) => ({ name: `permissions ${k}`, desc: l, icon: ICON.shield, run: set("permissions", k, `Permissions: ${l}`) })),
      { name: "review", desc: "Start a code review", icon: ICON.review, run: () => go("reviews") },
      { name: "fork", desc: "Fork this task into a new one", icon: ICON.fork, when: () => route.name === "task", run: () => { const t = byId(route.id); forkTask(t, t.versions[t.sel || 0].turns.length - 1); } },
      { name: "shortcuts", desc: "Show keyboard shortcuts", icon: ICON.keyboard, run: showShortcuts },
    ];
    return list.filter((c) => !c.when || c.when());
  }

  function completions(el) {
    const pop = document.createElement("div");
    pop.className = "complete hidden";
    el.closest("form").appendChild(pop);
    let items = [], index = 0, token = null;

    function update() {
      const before = el.value.slice(0, el.selectionStart);
      const slash = /^\/([\w -]*)$/.exec(before);
      const at = /(^|\s)@([\w./-]*)$/.exec(before);
      if (slash) {
        const q = slash[1].toLowerCase().trim();
        token = { type: "/", start: 0 };
        items = slashCommands().filter((c) => c.name.startsWith(q) || c.name.includes(q)).slice(0, 8)
          .map((c) => ({ label: "/" + c.name, desc: c.desc, icon: c.icon, run: c.run }));
      } else if (at) {
        const q = at[2].toLowerCase();
        token = { type: "@", start: before.length - at[2].length - 1 };
        items = knownFiles().filter((f) => f.toLowerCase().includes(q)).slice(0, 8)
          .map((f) => ({ label: f, desc: "", icon: ICON.file, file: f }));
      } else items = [];
      index = 0;
      render();
    }
    function render() {
      pop.classList.toggle("hidden", !items.length);
      pop.innerHTML = items.length ? `<div class="complete-head">${token.type === "/" ? "Commands" : "Files"}</div>` + items.map((it, i) =>
        `<button type="button" class="${i === index ? "active" : ""}" data-i="${i}">${it.icon}<span class="cl">${esc(it.label)}</span><span class="cd">${esc(it.desc)}</span></button>`).join("") : "";
    }
    function pick(i) {
      const it = items[i];
      if (!it) return;
      const caret = el.selectionStart;
      if (it.file) {
        el.value = el.value.slice(0, token.start) + "@" + it.file + " " + el.value.slice(caret);
        const pos = token.start + it.file.length + 2;
        el.setSelectionRange(pos, pos);
      } else {
        el.value = el.value.slice(caret).trimStart();
        it.run();
      }
      items = [];
      render();
      el.dispatchEvent(new Event("input"));
      el.focus();
    }
    pop.addEventListener("mousedown", (e) => { e.preventDefault(); const b = e.target.closest("[data-i]"); if (b) pick(+b.dataset.i); });
    return {
      update,
      close: () => { items = []; render(); },
      key(e) {
        if (!items.length) return false;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          index = (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
          render();
          return true;
        }
        if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(index); return true; }
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); items = []; render(); return true; }
        return false;
      },
    };
  }

  // ======================================================= command palette ===
  function paletteItems() {
    const t = route.name === "task" ? byId(route.id) : null;
    const nav = [
      ["Profile", ICON.user, () => go("profile")], ["Upgrade plan", ICON.rocket, () => go("upgrade")],
      ["Personalization", ICON.brain, () => go("personalization")], ["Help", ICON.help, () => go("help")],
      ...(IS_ADMIN ? [["Admin", ICON.shield, () => go("admin")], ["Knowledge", ICON.book, () => go("knowledge")]] : []),
      ["New chat", ICON.chat, () => go("chat")],
      ["New task", ICON.edit, () => go("code"), "N"],
      ["Go to Tasks", ICON.code, () => go("code")],
      ["Go to Code review", ICON.review, () => go("reviews")],
      ["Go to Automations", ICON.clock, () => go("automations")],
      ["Go to Environments", ICON.folder, () => go("environments")],
      ["Go to Integrations", ICON.plug, () => go("integrations")],
      ["Go to Settings", ICON.shield, () => go("settings")],
    ].map(([label, icon, run, kbd]) => ({ group: "Navigation", label, icon, run, kbd }));
    const actions = [
      { label: "Toggle theme", icon: ICON.sun, run: () => $("[data-action=toggle-theme]").click() },
      { label: "Toggle sidebar", icon: ICON.panel, run: toggleSidebar, kbd: "Ctrl B" },
      { label: "Keyboard shortcuts", icon: ICON.keyboard, run: showShortcuts, kbd: "?" },
      { label: "Connect an agent", icon: ICON.plug, run: () => go("settings") },
      ...(t ? [
        { label: "Toggle side panel", icon: ICON.panel, run: toggleInspector },
        { label: "Rename task", icon: ICON.edit, run: () => startRename(t) },
        { label: "Fork task", icon: ICON.fork, run: () => forkTask(t, t.versions[t.sel || 0].turns.length - 1) },
        { label: t.archived ? "Restore task" : "Archive task", icon: ICON.archive, run: () => archiveTask(t, true) },
        ...(stats(versionDiffs(t.versions[t.sel || 0])).files && !t.pr ? [{ label: "Create pull request", icon: ICON.pr, run: () => createPR(t, false) }] : []),
      ] : []),
    ].map((a) => ({ group: "Actions", ...a }));
    const recent = [...tasks].sort((a, b) => b.updated - a.updated).map((x) => ({
      group: "Tasks", label: x.title, icon: kindIcon(x.kind), run: () => go(`task/${x.id}`),
      hint: `${envById(x.envId).name} · ${ago(x.updated)}${x.archived ? " · archived" : ""}`, status: taskStatus(x),
    }));
    const chatItems = [...chats].sort((a, b) => b.updated - a.updated).map((c) => ({
      group: "Chats", label: c.title, icon: ICON.chat, run: () => go(`chat/${c.id}`), hint: ago(c.updated),
    }));
    return [...recent, ...chatItems, ...nav, ...actions];
  }

  function openPalette() {
    closeModal();
    const all = paletteItems();
    let shown = [], index = 0;
    $("#paletteRoot").innerHTML = `
      <div class="palette" role="dialog" aria-label="Command palette">
        <div class="palette-input">${ICON.review.replace("M8.5 11l2 2 3.5-3.5", "")}<input id="paletteInput" placeholder="Search tasks, pages and actions" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>
        <div class="palette-list" id="paletteList"></div>
        <div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
      </div>`;
    const input = $("#paletteInput");
    const list = $("#paletteList");
    function draw() {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      shown = all.filter((it) => words.every((w) => (it.label + " " + (it.hint || "")).toLowerCase().includes(w)));
      if (!words.length) shown = [...shown.filter((x) => x.group === "Tasks").slice(0, 6), ...shown.filter((x) => x.group !== "Tasks")];
      shown = shown.slice(0, 40);
      index = Math.min(index, Math.max(0, shown.length - 1));
      let group = "";
      list.innerHTML = shown.length ? shown.map((it, i) => {
        const head = it.group !== group ? `<div class="pg">${(group = it.group)}</div>` : "";
        return `${head}<button class="pi-row ${i === index ? "active" : ""}" data-pi="${i}">${it.icon}<span class="pl">${esc(it.label)}</span>
          ${it.status && it.status !== "done" ? badge(it.status) : ""}${it.hint ? `<span class="ph">${esc(it.hint)}</span>` : ""}${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ""}</button>`;
      }).join("") : `<div class="palette-empty">No results for "${esc(input.value)}"</div>`;
      list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
    }
    const run = (i) => { const it = shown[i]; if (!it) return; closePalette(); it.run(); };
    input.addEventListener("input", () => { index = 0; draw(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); index = (index + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); }
      else if (e.key === "Enter") { e.preventDefault(); run(index); }
      else if (e.key === "Escape") { e.preventDefault(); closePalette(); }
    });
    list.addEventListener("mousemove", (e) => { const b = e.target.closest("[data-pi]"); if (b && +b.dataset.pi !== index) { index = +b.dataset.pi; $$(".pi-row", list).forEach((r) => r.classList.toggle("active", r === b)); } });
    list.addEventListener("click", (e) => { const b = e.target.closest("[data-pi]"); if (b) run(+b.dataset.pi); });
    $("#paletteRoot").onclick = (e) => { if (e.target.id === "paletteRoot") closePalette(); };
    draw();
    input.focus();
  }
  const closePalette = () => { $("#paletteRoot").innerHTML = ""; };

  function showShortcuts() {
    closePalette();
    const rows = [
      ["Command palette", "Ctrl K"], ["New task", "N"], ["Focus the message box", "/"], ["Send", "Enter"], ["New line", "Shift Enter"],
      ["Slash commands", "/ at start"], ["Mention a file", "@"], ["Toggle sidebar", "Ctrl B"], ["Stop task / close dialog", "Esc"], ["Show shortcuts", "?"],
    ];
    $("#modalRoot").innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h2>Keyboard shortcuts</h2>
      <div class="shortcuts">${rows.map(([l, k]) => `<div><span>${l}</span><span>${k.split(" ").map((x) => `<kbd>${esc(x)}</kbd>`).join("")}</span></div>`).join("")}</div>
      <div class="foot"><button class="btn" data-action="close-modal">Close</button></div></div>`;
  }

  // ================================================================ events ===
  function onClick(e) {
    const el = (s) => e.target.closest(s);
    let x;
    if (!el(".menu") && !el("[data-action=pr-menu]") && !el("[data-action=user-menu]") && !el("[data-adm=more]")) closeMenus();
    if ((x = el("[data-theme-set]"))) { settings.theme = x.dataset.themeSet; saveSettings(); applyTheme(); return viewPersonalization(); }
    if ((x = el("[data-m-go-page]"))) return go(x.dataset.mGoPage);
    if ((x = el("[data-copy-text]"))) return copy(x.dataset.copyText);
    if ((x = el("[data-upgrade]"))) {
      x.disabled = true;
      call("/upgrade", { plan: x.dataset.upgrade }).then((r) => { toast(r.message); x.textContent = "Request sent"; },
        (err) => { toast(err.message); x.disabled = false; });
      return;
    }
    if ((x = el("[data-chat-del]"))) { e.preventDefault(); e.stopPropagation(); return deleteChat(x.dataset.chatDel); }
    if ((x = el("[data-chat-copy]"))) return copy(chatById(route.id).messages[+x.dataset.chatCopy].content);
    if ((x = el("[data-chat-regen]"))) return regenerate(chatById(route.id));
    if ((x = el("[data-chat-edit]"))) {
      const c = chatById(route.id);
      if (chatRuns.has(c.id)) return toast("Wait for the reply to finish, or press Stop");
      chatEditing = { chat: c.id, i: +x.dataset.chatEdit, text: c.messages[+x.dataset.chatEdit].content };
      return updateChat();
    }
    if (el("[data-chat-edit-cancel]")) { chatEditing = null; return updateChat(); }
    if (el("[data-chat-edit-save]")) return saveChatEdit();
    if ((x = el("[data-chat-suggest]"))) { const i = $("#chatInput"); i.value = x.dataset.chatSuggest; i.dispatchEvent(new Event("input")); return i.focus(); }
    if (e.target.id === "modalRoot") return closeModal();

    if ((x = el("[data-action]"))) {
      const a = x.dataset.action;
      const t = byId(route.id);
      if (a === "open-nav") $("#app").classList.add("nav-open");
      else if (a === "close-nav") $("#app").classList.remove("nav-open");
      else if (a === "toggle-theme") {
        settings.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        saveSettings(); applyTheme();
        if (route.name === "personalization") viewPersonalization();
      }
      else if (a === "user-menu") toggleUserMenu();
      else if (a === "toggle-chat-web") {
        settings.chatWeb = settings.chatWeb === false;
        saveSettings();
        x.classList.toggle("on", settings.chatWeb);
        toast(settings.chatWeb ? "Search is on: answers use the web and cite sources" : "Search is off: answers use the model and your knowledge only");
      }
      else if (a === "logout") logout();
      else if (a === "attach") $("#fileInput")?.click();
      else if (a === "toggle-web") { settings.web = !settings.web; saveSettings(); x.classList.toggle("on", settings.web); }
      else if (a === "toggle-goal") { goalOn = !goalOn; x.classList.toggle("on", goalOn); $("#goalBox").classList.toggle("hidden", !goalOn); if (goalOn) $("#criteria").focus(); }
      else if (a === "archive-task" && t) archiveTask(t, true);
      else if (a === "palette") openPalette();
      else if (a === "toggle-sidebar") toggleSidebar();
      else if (a === "toggle-inspector") toggleInspector();
      else if (a === "rename" && t) startRename(t);
      else if (a === "rename-chat" && chatById(route.id)) startRename(chatById(route.id), saveChats, () => { crumbs(`<b class="rename" data-action="rename-chat" title="Click to rename">${esc(chatById(route.id).title)}</b>`); renderSidebar(); });
      else if (a === "shortcuts") showShortcuts();
      else if (a === "create-pr" && t) createPR(t, false);
      else if (a === "pr-menu" && t) { if ($(".menu")) closeMenus(); else prMenu(x, t); }
      else if (a === "reload-preview") { const f = $("#previewFrame"); if (f) f.src = f.src; }
      else if (a === "new-auto") autoModal();
      else if (a === "new-env") envModal();
      else if (a === "add-project") addProjectModal();
      else if (a === "new-mcp") mcpModal();
      else if (a === "new-skill") skillModal();
      else if (a === "close-modal") closeModal();
      else if (a === "ping") {
        x.disabled = true;
        API.ping().then((r) => { toast(r.ok ? `✓ ${r.text}` : `✗ ${r.text}`); x.disabled = false; });
      }
      else if (a === "export") download(`bajuun-tasks-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(tasks, null, 2), "application/json");
      else if (a === "clear-tasks" && confirm("Delete all tasks permanently? This cannot be undone.")) {
        [...tasks].forEach(stopTask); tasks = []; saveTasks(); toast("All tasks deleted"); viewSettings(); renderSidebar();
      }
      return;
    }

    if ((x = el("[data-archive]"))) {
      e.stopPropagation();
      archiveTask(byId(x.dataset.archive), false);
    }
    else if ((x = el("[data-delete]"))) {
      e.stopPropagation();
      if (!confirm("Delete this task permanently?")) return;
      const t = byId(x.dataset.delete);
      stopTask(t);
      tasks = tasks.filter((y) => y !== t);
      saveTasks(); paint();
    }
    else if ((x = el("[data-open]"))) go(`task/${x.dataset.open}`);
    else if ((x = el("[data-filter]"))) { homeFilter = x.dataset.filter; $$(".tab").forEach((b) => b.classList.toggle("active", b === x)); updateTaskList(); }
    else if ((x = el("[data-suggest]"))) { const i = $("#prompt"); i.value = x.dataset.suggest || x.textContent.trim(); i.dispatchEvent(new Event("input")); i.focus(); }
    else if ((x = el("[data-unattach]"))) { draftImages.splice(+x.dataset.unattach, 1); renderAttachments(); }
    else if ((x = el("[data-copy-code]"))) copy(x.parentElement.querySelector("code").textContent);
    else if ((x = el("[data-itab]"))) {
      inspectorTab = x.dataset.itab;
      renderInspectorTabs();
      lastInspectorSig = "";
      const t = byId(route.id);
      if (inspectorTab === "preview") renderPreviewIfNeeded(t); else updateTask();
    }
    else if ((x = el("[data-version]"))) { byId(route.id).sel = +x.dataset.version; saveTasks(); updateTask(true); }
    else if ((x = el("[data-collapse]"))) {
      const k = x.dataset.collapse;
      collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k);
      x.parentElement.classList.toggle("collapsed");
    }
    else if ((x = el("[data-jump]"))) {
      if (inspectorTab !== "diff") { inspectorTab = "diff"; renderInspectorTabs(); lastInspectorSig = ""; updateTask(); }
      const f = $(`.file-diff[data-file="${CSS.escape(x.dataset.jump)}"]`);
      if (f) { f.scrollIntoView({ behavior: "smooth", block: "start" }); f.classList.remove("flash"); void f.offsetWidth; f.classList.add("flash"); }
    }
    else if ((x = el("[data-approve]"))) {
      const t = byId(route.id);
      if (x.dataset.allow === "always") {
        t.permissions = "auto";
        toast("Commands are now auto-approved in this task");
        for (const v of t.versions) for (const a of lastTurn(v)?.approvals || []) {
          if (a.state === "pending") { approvals.get(a.id)?.(true); approvals.delete(a.id); }
        }
      }
      approvals.get(x.dataset.approve)?.(x.dataset.allow !== "0");
      approvals.delete(x.dataset.approve);
    }
    else if ((x = el("[data-copy-turn]"))) { const t = byId(route.id); copy(t.versions[t.sel || 0].turns[+x.dataset.copyTurn].text); }
    else if ((x = el("[data-retry]"))) {
      const t = byId(route.id);
      const v = t.versions[t.sel || 0];
      const tu = v.turns.splice(+x.dataset.retry, 1)[0];
      runTurn(t, t.sel || 0, tu.prompt, tu.kind, tu.images);
    }
    else if ((x = el("[data-fork]"))) forkTask(byId(route.id), +x.dataset.fork);
    else if ((x = el("[data-edit]"))) {
      const t = byId(route.id);
      if ([...running.keys()].some((k) => k.startsWith(t.id + ":"))) return toast("Stop the task before editing a message");
      editing = { task: t.id, turn: +x.dataset.edit, text: t.versions[t.sel || 0].turns[+x.dataset.edit].prompt };
      updateTask();
    }
    else if (el("[data-edit-cancel]")) { editing = null; updateTask(); }
    else if (el("[data-edit-save]")) saveEdit();
    else if ((x = el("[data-unqueue]"))) { byId(route.id).queue.splice(+x.dataset.unqueue, 1); saveTasks(); paint(); }
    else if ((x = el("[data-auto-run]"))) { runAutomation(autos.find((a) => a.id === x.dataset.autoRun)); }
    else if ((x = el("[data-auto-edit]"))) autoModal(autos.find((a) => a.id === x.dataset.autoEdit));
    else if ((x = el("[data-auto-del]")) && confirm("Delete this automation?")) { autos = autos.filter((a) => a.id !== x.dataset.autoDel); write(KEY.autos, autos); viewAutomations(); }
    else if ((x = el("[data-env-edit]"))) envModal(envById(x.dataset.envEdit));
    else if ((x = el("[data-env-del]"))) {
      if (envs.length === 1) return toast("Keep at least one environment");
      if (!confirm("Delete this environment?")) return;
      envs = envs.filter((y) => y.id !== x.dataset.envDel);
      if (!envs.some((y) => y.id === settings.envId)) { settings.envId = envs[0].id; saveSettings(); }
      write(KEY.envs, envs); viewEnvironments();
    }
    else if ((x = el("[data-mcp-del]"))) { integ.mcp = integ.mcp.filter((m) => m.id !== x.dataset.mcpDel); write(KEY.integ, integ); viewIntegrations(); }
    else if ((x = el("[data-skill-edit]"))) skillModal(integ.skills.find((s) => s.id === x.dataset.skillEdit));
    else if ((x = el("[data-skill-del]"))) { integ.skills = integ.skills.filter((s) => s.id !== x.dataset.skillDel); write(KEY.integ, integ); viewIntegrations(); }
    else if ((x = el("[data-mem-del]"))) { settings.memory.splice(+x.dataset.memDel, 1); saveSettings(); viewSettings(); }
  }

  // Discard runs before the collapse handler would see the click.
  function onDiscard(e) {
    const x = e.target.closest("[data-discard]");
    if (!x) return;
    e.stopPropagation();
    const t = byId(route.id);
    const v = t.versions[t.sel || 0];
    v.discarded = v.discarded || [];
    const i = v.discarded.indexOf(x.dataset.discard);
    if (i >= 0) v.discarded.splice(i, 1); else v.discarded.push(x.dataset.discard);
    saveTasks();
    lastInspectorSig = "";
    updateTask();
  }

  function onChange(e) {
    const x = e.target;
    if (x.id === "fileInput") { addImages([...x.files]); x.value = ""; return; }
    if (x.dataset.set) {
      settings[x.dataset.set] = x.value;
      if (x.dataset.set === "mode") settings.modeChosen = true;
      saveSettings();
      if (x.dataset.set === "theme") applyTheme();
      if (["mode", "endpoint"].includes(x.dataset.set)) {
        renderStatus();
        if (settings.mode === "http") connectServer();
        else { API.MODELS.splice(0, API.MODELS.length, ...API.DEMO_MODELS); settings.model = settings.chatModel = API.MODELS[0].id; saveSettings(); }
      }
    }
    if (x.dataset.setNum) { settings[x.dataset.setNum] = +x.value; saveSettings(); }
    if (x.dataset.setBool) {
      settings[x.dataset.setBool] = x.checked;
      saveSettings();
      if (x.dataset.setBool === "notify" && x.checked && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
    }
    if (x.dataset.autoToggle) { autos.find((a) => a.id === x.dataset.autoToggle).enabled = x.checked; write(KEY.autos, autos); viewAutomations(); }
    if (x.dataset.mcpToggle) { integ.mcp.find((m) => m.id === x.dataset.mcpToggle).enabled = x.checked; write(KEY.integ, integ); }
    if (x.dataset.skillToggle) { integ.skills.find((s) => s.id === x.dataset.skillToggle).enabled = x.checked; write(KEY.integ, integ); }
  }

  function bind() {
    document.addEventListener("click", onDiscard, true);
    document.addEventListener("click", onClick);
    document.addEventListener("change", onChange);
    document.addEventListener("input", (e) => { if (e.target.dataset?.set === "instructions") { settings.instructions = e.target.value; saveSettings(); } });
    // Remember which work logs the user opened so re-renders keep them open.
    document.addEventListener("toggle", (e) => {
      const d = e.target.closest?.("[data-turn]");
      if (!d) return;
      const t = byId(route.id);
      const tu = t?.versions[t.sel || 0].turns[+d.dataset.turn];
      if (tu && tu.status !== "running") tu.open = d.open;
    }, true);
    document.addEventListener("keydown", (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); $("#paletteRoot").innerHTML ? closePalette() : openPalette(); return; }
      if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSidebar(); return; }
      if ($("#paletteRoot").innerHTML) return;
      if (!typing && !mod && !e.altKey) {
        if (e.key === "n" || e.key === "N") { e.preventDefault(); go(route.name === "chat" ? "chat" : "code"); return; }
        if (e.key === "?") { e.preventDefault(); showShortcuts(); return; }
        if (e.key === "/") { const c = $("#prompt") || $("#followInput"); if (c) { e.preventDefault(); c.focus(); } return; }
      }
      if (e.key === "Escape") {
        if (editing) { editing = null; updateTask(); }
        else if (chatEditing) { chatEditing = null; updateChat(); }
        else if (route.name === "chat" && chatRuns.has(route.id)) stopChat(chatById(route.id));
        else if ($("#modalRoot").innerHTML) closeModal();
        else if ($(".menu")) closeMenus();
        else if (route.name === "task") { const t = byId(route.id); if ([...running.keys()].some((k) => k.startsWith(t.id + ":"))) stopTask(t); }
      }
    });
    document.addEventListener("input", (e) => {
      if (e.target.id === "editInput" && editing) editing.text = e.target.value;
      if (e.target.id === "chatEditInput" && chatEditing) chatEditing.text = e.target.value;
    });
    window.addEventListener("hashchange", render);
    matchMedia("(prefers-color-scheme: light)").addEventListener("change", applyTheme);
    // Tick "Working for Xs" timers and relative times.
    setInterval(() => { if (running.size) paint(); }, 1000);
    setInterval(() => { if (route.name === "home" || route.name === "reviews") updateTaskList(); }, 60000);
  }

  // ======================================================= agent server ===
  // When the page is served by the Mbunie AI server, connect to it automatically
  // (unless the user picked a mode by hand), then load its models and projects.
  async function connectServer() {
    if (settings.mode === "demo" && !settings.modeChosen && location.protocol.startsWith("http")) {
      const found = await fetch("/api/health", { signal: AbortSignal.timeout(3000) })
        .then((r) => r.ok && r.json()).then((j) => j && j.server === "mbunie-ai").catch(() => false);
      if (!found) return;
      settings.mode = "http";
      settings.endpoint = location.origin + "/api";
      saveSettings();
      toast("Connected to the Mbunie AI server");
    }
    if (settings.mode !== "http") return;
    try {
      const { models, default: def, chat_default: chatDef } = await API.loadModels();
      if (models.length) {
        API.MODELS.splice(0, API.MODELS.length, ...models);
        const fallback = (models.find((m) => m.id === def) || models[0]).id;
        if (!models.some((m) => m.id === settings.model)) settings.model = fallback;
        if (!models.some((m) => m.id === settings.chatModel)) settings.chatModel = (models.find((m) => m.id === chatDef) || models[0]).id;
      } else toast("The server has no models. Start Ollama (ollama serve) and reload.");
      about = { ...about, ...(await API.loadAbout().catch(() => ({}))) };
      const projects = CAN_CODE ? await API.loadProjects().catch(() => []) : [];
      for (const p of projects) {
        if (envs.some((e) => e.repo === p.path || (!e.repo && e.name === p.name))) continue;
        envs.push({ id: "env-" + uid(), name: p.name, repo: p.path, branches: p.branches, setup: "", internet: false, agents: "" });
      }
      write(KEY.envs, envs);
      saveSettings();
      renderStatus();
      if (!document.activeElement?.value) render();
    } catch (e) {
      toast(`Could not reach the agent server: ${e.message}`);
    }
  }

  // ================================================================== init ===
  if (ME) { settings.mode = "http"; settings.endpoint = location.origin + "/api"; settings.modeChosen = true; }
  if (!CAN_CODE) $("#app").classList.add("chat-only");
  if (!location.hash || location.hash === "#/" || (!CAN_CODE && !/^#\/(chat|profile|upgrade|personalization|help|settings)/.test(location.hash))) {
    history.replaceState(null, "", "#/chat");
  }
  API.configure({ mode: settings.mode, endpoint: settings.endpoint });
  applyTheme();
  $("#app").classList.toggle("sb-collapsed", settings.sidebar === false);
  bind();
  render();
  connectServer();
})();
