/* The right side of a task: file changes, terminal output and a preview of the dev server. */
import { useEffect, useMemo, useRef, useState } from "react";
import hljs from "highlight.js/lib/common";
import "highlight.js/styles/github-dark.css";
import { useCode } from "../context/Code";
import { selected, taskStatus, versionDiffs } from "../lib/tasks";
import Icon from "./Icon";
import { DiffStat } from "./ui";

const LANGS = { js: "javascript", jsx: "javascript", mjs: "javascript", ts: "typescript", tsx: "typescript", py: "python", rb: "ruby",
  go: "go", rs: "rust", java: "java", kt: "kotlin", c: "c", h: "c", cpp: "cpp", cs: "csharp", php: "php", css: "css", scss: "scss",
  html: "xml", xml: "xml", svg: "xml", vue: "xml", json: "json", yml: "yaml", yaml: "yaml", md: "markdown", sh: "bash", bash: "bash",
  sql: "sql", toml: "ini", ini: "ini" };

const escape = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

/** Both highlight.js and escape() return HTML in which the file's own text cannot form tags. */
function highlight(text, path) {
  const lang = LANGS[path.split(".").pop().toLowerCase()];
  if (!lang || !hljs.getLanguage(lang)) return escape(text);
  try { return hljs.highlight(text, { language: lang, ignoreIllegals: true }).value; } catch { return escape(text); }
}

function Patch({ patch, path }) {
  const rows = useMemo(() => {
    let before = 0, after = 0;
    return patch.split("\n").map((line) => {
      const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      if (hunk) { before = +hunk[1]; after = +hunk[2]; return { kind: "hunk", text: line }; }
      if (line.startsWith("\\")) return { kind: "hunk", text: line.slice(2) };
      const html = highlight(line.slice(1), path);
      if (line[0] === "+") return { kind: "add", b: after++, sign: "+", html };
      if (line[0] === "-") return { kind: "del", a: before++, sign: "−", html };
      return { a: before++, b: after++, html };
    });
  }, [patch, path]);
  return (
    <div className="overflow-x-auto bg-[#0d1117] py-1 font-mono text-xs leading-5 text-[#c9d1d9]">
      <div className="w-max min-w-full">
        {rows.map((r, i) => r.kind === "hunk" ? <div key={i} className="px-3 text-sky-400/80">{r.text}</div> : (
          <div key={i} className={`flex pr-3 ${r.kind === "add" ? "bg-emerald-500/15" : r.kind === "del" ? "bg-red-500/15" : ""}`}>
            <span className="w-10 shrink-0 select-none pr-2 text-right opacity-40">{r.a}</span>
            <span className="w-10 shrink-0 select-none pr-2 text-right opacity-40">{r.b}</span>
            <span className="w-4 shrink-0 select-none">{r.sign}</span>
            <span className="whitespace-pre" dangerouslySetInnerHTML={{ __html: r.html }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Diffs({ task, jump }) {
  const code = useCode();
  const [collapsed, setCollapsed] = useState(() => new Set());
  const refs = useRef(new Map());
  const diffs = versionDiffs(selected(task));
  useEffect(() => {
    if (!jump) return;
    setCollapsed((s) => { const next = new Set(s); next.delete(jump.path); return next; });
    refs.current.get(jump.path)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [jump]);
  const toggle = (path) => setCollapsed((s) => { const next = new Set(s); next.has(path) ? next.delete(path) : next.add(path); return next; });
  if (!diffs.length) {
    return <p className="p-6 text-center text-faint">{taskStatus(task) === "running" ? "Changes will appear here as Mbunie AI works" : task.kind === "code" ? "No file changes in this version" : "This task doesn't change files"}</p>;
  }
  return (
    <div className="space-y-3 p-3">
      {diffs.map((f) => (
        <div key={f.path} ref={(el) => refs.current.set(f.path, el)} className={`overflow-hidden rounded-lg border border-line ${f.discarded ? "opacity-50" : ""}`}>
          <div className="flex items-center gap-2 bg-panel px-2 py-1.5">
            <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => toggle(f.path)} aria-expanded={!collapsed.has(f.path)}>
              <Icon name={collapsed.has(f.path) ? "chev" : "down"} className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-mono text-xs">{f.path}</span>
              <DiffStat diffs={[{ ...f, discarded: false }]} />
              <span className="text-xs text-faint">{{ A: "Added", M: "Modified", D: "Deleted" }[f.status] || f.status}</span>
            </button>
            <button className="btn !px-2 !py-0.5 text-xs" onClick={() => code.discard(task, f.path)} title={f.discarded ? "Keep this change" : "Discard this change"}>{f.discarded ? "Restore" : "Discard"}</button>
          </div>
          {!collapsed.has(f.path) && <Patch patch={f.patch} path={f.path} />}
        </div>
      ))}
    </div>
  );
}

function Terminal({ task }) {
  const lines = selected(task).turns.flatMap((t) => t.logs);
  const end = useRef(null);
  useEffect(() => { end.current.scrollIntoView({ block: "nearest" }); }, [lines.length]);
  const color = (l) => l.startsWith("$ ") ? "text-sky-300" : l.startsWith("✓") ? "text-emerald-400" : l.startsWith("#") ? "opacity-50" : "";
  return (
    <pre className="min-h-full whitespace-pre-wrap break-words bg-[#0d1117] p-3 font-mono text-xs leading-5 text-[#c9d1d9]">
      {lines.length ? lines.join("\n\n").split("\n").map((l, i) => <div key={i} className={color(l)}>{l || " "}</div>) : <span className="opacity-50">No terminal output yet</span>}
      <div ref={end} />
    </pre>
  );
}

function Preview({ task }) {
  const code = useCode();
  const [url, setUrl] = useState(task.previewUrl || "http://localhost:3000");
  const [reload, setReload] = useState(0);
  const open = (e) => {
    e.preventDefault();
    let next = url.trim();
    if (next && !/^https?:\/\//.test(next)) next = `http://${next}`;
    setUrl(next);
    code.setPreview(task, next);
  };
  return (
    <div className="flex h-full flex-col">
      <form onSubmit={open} className="flex gap-2 p-2">
        <button type="button" className="icon-btn" onClick={() => setReload((n) => n + 1)} aria-label="Reload" title="Reload"><Icon name="retry" /></button>
        <input className="input !py-1.5" value={url} onChange={(e) => setUrl(e.target.value)} spellCheck="false" aria-label="Preview address" />
        <button className="btn">Open</button>
      </form>
      {task.previewUrl
        ? <iframe key={reload} title="Preview" src={task.previewUrl} sandbox="allow-scripts allow-forms allow-same-origin allow-popups" className="w-full flex-1 bg-white" />
        : <p className="p-6 text-center text-faint">Enter the URL of your dev server to preview the app here while Mbunie AI works.</p>}
    </div>
  );
}

export default function Inspector({ task, tab, setTab, jump }) {
  const diffs = versionDiffs(selected(task));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-line px-2">
        {[["diff", "Diff"], ["terminal", "Terminal"], ["preview", "Preview"]].map(([k, label]) => (
          <button key={k} className={`tab ${tab === k ? "tab-on" : ""}`} onClick={() => setTab(k)}>{label}</button>
        ))}
        <span className="ml-auto pr-2"><DiffStat diffs={diffs} /></span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "diff" ? <Diffs task={task} jump={jump} /> : tab === "terminal" ? <Terminal task={task} /> : <Preview key={task.id} task={task} />}
      </div>
    </div>
  );
}
