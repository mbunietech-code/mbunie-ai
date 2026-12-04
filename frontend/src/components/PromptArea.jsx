/* The message box of the Code pages: grows with its text and completes "/" commands and "@" file names. */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";
import { ATTEMPTS, EFFORTS, PERMS } from "../lib/tasks";
import Icon from "./Icon";

const COMMON_FILES = ["src/App.jsx", "src/main.jsx", "src/index.css", "package.json", "README.md", "AGENTS.md"];

const PromptArea = forwardRef(function PromptArea({ value, onChange, onSubmit, commands = [], className = "", ...props }, ref) {
  const { settings, saveSettings, models } = useApp();
  const code = useCode();
  const toast = useToast();
  const navigate = useNavigate();
  const area = useRef(null);
  const [caret, setCaret] = useState(0);
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState(true);
  useImperativeHandle(ref, () => area.current);

  useEffect(() => {
    const el = area.current;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);

  const set = (patch, message) => () => { saveSettings(patch); toast(message); };
  const allCommands = () => [
    ...commands,
    { name: "web", desc: "Toggle web search", icon: "globe", run: set({ web: !settings.web }, `Web search ${settings.web ? "off" : "on"}`) },
    ...Object.entries(ATTEMPTS).map(([n, l]) => ({ name: `attempts ${n}`, desc: `Run ${n} agent(s) in parallel`, icon: "layers", run: set({ attempts: +n }, `${l} attempts`) })),
    ...Object.entries(EFFORTS).map(([k, l]) => ({ name: `effort ${k}`, desc: `${l} reasoning effort`, icon: "brain", run: set({ effort: k }, `Reasoning effort: ${l}`) })),
    ...models.map((m) => ({ name: `model ${m.id}`, desc: `Use ${m.name}`, icon: "spark", run: set({ model: m.id }, `Model: ${m.name}`) })),
    ...Object.entries(PERMS).map(([k, l]) => ({ name: `permissions ${k}`, desc: l, icon: "shield", run: set({ permissions: k }, `Permissions: ${l}`) })),
    { name: "review", desc: "Start a code review", icon: "review", run: () => navigate("/reviews") },
  ];

  const before = value.slice(0, caret);
  const slash = /^\/([\w -]*)$/.exec(before);
  const at = /(^|\s)@([\w./-]*)$/.exec(before);
  let items = [];
  if (!dismissed && slash) {
    const q = slash[1].toLowerCase().trim();
    items = allCommands().filter((c) => c.name.includes(q)).map((c) => ({ ...c, label: `/${c.name}` }));
  } else if (!dismissed && at) {
    const files = new Set(COMMON_FILES);
    for (const t of code.data.tasks) for (const v of t.versions) for (const turn of v.turns) for (const d of turn.diffs || []) files.add(d.path);
    items = [...files].sort().filter((f) => f.toLowerCase().includes(at[2].toLowerCase())).map((f) => ({ label: f, icon: "file", file: f }));
  }
  items = items.slice(0, 8);
  const active = Math.min(index, items.length - 1);

  const pick = (item) => {
    setDismissed(true);
    if (!item.file) { onChange(value.slice(caret).trimStart()); item.run(); return; }
    const start = before.length - at[2].length - 1;
    onChange(`${value.slice(0, start)}@${item.file} ${value.slice(caret)}`);
    const next = start + item.file.length + 2;
    requestAnimationFrame(() => { area.current.focus(); area.current.setSelectionRange(next, next); setCaret(next); });
  };

  const onKeyDown = (e) => {
    if (items.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setIndex((active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(items[active]); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setDismissed(true); return; }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSubmit(); }
  };

  return (
    <div className="relative">
      <textarea ref={area} data-prompt value={value} {...props}
        className={`w-full resize-none bg-transparent px-1 py-1 text-[15px] outline-none placeholder:text-faint ${className}`}
        onChange={(e) => { onChange(e.target.value); setCaret(e.target.selectionStart); setIndex(0); setDismissed(false); }}
        onSelect={(e) => setCaret(e.target.selectionStart)}
        onBlur={() => setDismissed(true)}
        onKeyDown={onKeyDown} />
      {items.length > 0 && (
        <div className="absolute bottom-full left-0 z-30 mb-2 w-full max-w-md rounded-xl border border-edge bg-panel p-1.5 shadow-2xl">
          {items.map((item, i) => (
            <button type="button" key={item.label} onMouseDown={(e) => { e.preventDefault(); pick(item); }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left ${i === active ? "bg-hover" : ""}`}>
              <Icon name={item.icon} /><span className="truncate font-mono text-xs">{item.label}</span><span className="ml-auto truncate text-xs text-faint">{item.desc}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export default PromptArea;
