import { useEffect, useRef, useState } from "react";
import { useMatch, useNavigate } from "react-router-dom";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { ago } from "../lib/format";
import { KIND_ICON, selected, stats, taskStatus, versionDiffs } from "../lib/tasks";
import useLogout from "../lib/useLogout";
import useTaskActions from "../lib/useTaskActions";
import Icon from "./Icon";
import { Modal, TaskBadge } from "./ui";

export default function CommandPalette({ onClose, onToggleSidebar, onToggleTheme }) {
  const { me, chats, canCode, isAdmin } = useApp();
  const code = useCode();
  const actions = useTaskActions();
  const logout = useLogout();
  const navigate = useNavigate();
  const id = useMatch("/task/:id")?.params.id;
  const task = id && code.byId(id);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const list = useRef(null);

  const page = (label, icon, path) => ({ group: "Navigation", label, icon, run: () => navigate(path) });
  const action = (label, icon, run) => ({ group: "Actions", label, icon, run });
  const all = [
    ...(canCode ? [...code.data.tasks].sort((a, b) => b.updated - a.updated).map((t) => ({
      group: "Tasks", label: t.title, icon: KIND_ICON[t.kind], status: taskStatus(t), run: () => navigate(`/task/${t.id}`),
      hint: `${code.envById(t.envId).name} · ${ago(t.updated)}${t.archived ? " · archived" : ""}`,
    })) : []),
    ...[...chats].sort((a, b) => b.updated - a.updated).map((c) => ({ group: "Chats", label: c.title, icon: "chat", hint: ago(c.updated), run: () => navigate(`/chat/${c.id}`) })),
    page("New chat", "chat", "/chat"),
    ...(canCode ? [page("New task", "edit", "/code"), page("Code review", "review", "/reviews"), page("Automations", "clock", "/automations"), page("Environments", "layers", "/environments"), page("Projects", "folder", "/projects"), page("Integrations", "plug", "/integrations")] : []),
    page("Search chats", "search", "/search"), page("History", "history", "/history"), page("Settings", "gear", "/settings"),
    page("Personalization", "brain", "/personalization"), page("Help", "help", "/help"),
    ...(me ? [page("Profile", "user", "/profile"), page("Upgrade plan", "rocket", "/upgrade")] : []),
    ...(isAdmin ? [page("Admin", "shield", "/admin"), page("Knowledge", "book", "/knowledge")] : []),
    action("Toggle theme", "sun", onToggleTheme),
    action("Toggle sidebar", "sidebar", onToggleSidebar),
    action("Keyboard shortcuts", "keyboard", () => dispatchEvent(new Event("mbunie:shortcuts"))),
    ...(me ? [action("Log out", "logout", logout)] : []),
    ...(task ? [
      action("Toggle side panel", "panel", () => dispatchEvent(new Event("mbunie:panel"))),
      action("Rename task", "edit", () => setTimeout(() => dispatchEvent(new Event("mbunie:rename")))),
      action("Fork task", "fork", () => actions.fork(task)),
      action(task.archived ? "Restore task" : "Archive task", "archive", () => actions.archive(task, true)),
      ...(stats(versionDiffs(selected(task))).files && !task.pr && !code.isBusy(task) ? [action("Create pull request", "pr", () => code.createPR(task, false))] : []),
    ] : []),
  ];

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = all.filter((x) => words.every((w) => `${x.label} ${x.hint || ""}`.toLowerCase().includes(w)));
  if (!words.length) shown = [...shown.filter((x) => x.group === "Tasks").slice(0, 5), ...shown.filter((x) => x.group === "Chats").slice(0, 5), ...shown.filter((x) => x.group !== "Tasks" && x.group !== "Chats")];
  shown = shown.slice(0, 40);
  const active = Math.min(index, Math.max(0, shown.length - 1));

  useEffect(() => { list.current.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" }); }, [active]);

  const run = (item) => { if (!item) return; onClose(); item.run(); };
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setIndex((active + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length)); }
    else if (e.key === "Enter") { e.preventDefault(); run(shown[active]); }
  };

  return (
    <Modal onClose={onClose} className="max-w-xl self-start sm:!mt-24 sm:self-start">
      <input className="input" value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0); }} onKeyDown={onKeyDown} placeholder="Search tasks, chats, pages and actions" aria-label="Search" spellCheck="false" />
      <div ref={list} className="max-h-[50vh] overflow-y-auto">
        {!shown.length && <p className="p-4 text-center text-faint">No results for "{query}"</p>}
        {shown.map((item, i) => (
          <div key={i}>
            {item.group !== shown[i - 1]?.group && <p className="px-2 pb-1 pt-2 text-xs text-faint">{item.group}</p>}
            <button data-active={i === active || undefined} onMouseMove={() => setIndex(i)} onClick={() => run(item)} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left ${i === active ? "bg-hover" : ""}`}>
              <Icon name={item.icon} /><span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.status && <TaskBadge status={item.status} />}{item.hint && <small className="truncate text-faint">{item.hint}</small>}
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
