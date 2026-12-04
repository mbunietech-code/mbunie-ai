import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";
import { download } from "../lib/format";
import { buildPatch, EFFORTS, KIND_LABEL, LOCATIONS, PERMS, selected, stats, taskStatus, versionDiffs, versionStatus } from "../lib/tasks";
import useCopy from "../lib/useCopy";
import useAttachments from "../lib/useAttachments";
import useTaskActions from "../lib/useTaskActions";
import AddMenu from "../components/AddMenu";
import { Thumbnails } from "../components/Attachments";
import DropZone from "../components/DropZone";
import FileChips from "../components/FileChips";
import Icon from "../components/Icon";
import Inspector from "../components/Inspector";
import PromptArea from "../components/PromptArea";
import Turn from "../components/Turn";
import { Badge, DiffStat, Menu, MenuItem, overlayOpen, Spinner } from "../components/ui";

function TaskActions({ task, onPanel }) {
  const { me } = useApp();
  const code = useCode();
  const actions = useTaskActions();
  const copy = useCopy();
  const diffs = versionDiffs(selected(task));
  const patch = buildPatch(diffs);
  const created = task.pr ? (task.pr.number ? "PR created" : "Committed") : "Create PR";
  return (
    <div className="flex items-center gap-1.5">
      {task.pr && <Badge title={task.pr.branch}><Icon name="pr" className="h-3 w-3" />{task.pr.number ? `PR #${task.pr.number}` : "Committed"}{task.pr.demo ? " (demo)" : ""}</Badge>}
      <button className="icon-btn" onClick={onPanel} aria-label="Toggle side panel" title="Toggle side panel"><Icon name="panel" /></button>
      <button className="icon-btn" onClick={() => actions.archive(task, true)} aria-label={task.archived ? "Restore" : "Archive"} title={task.archived ? "Restore" : "Archive"}><Icon name="archive" /></button>
      <button className="btn btn-primary" disabled={!stats(diffs).files || code.isBusy(task) || !!task.pr} onClick={() => code.createPR(task, false)}><Icon name="pr" /><span className="hidden sm:inline">{created}</span></button>
      <Menu button={({ toggle }) => <button className="icon-btn" onClick={toggle} aria-label="More actions"><Icon name="down" /></button>}>
        {(close) => {
          const item = (icon, label, run, disabled) => <MenuItem icon={icon} disabled={disabled} onClick={() => { close(); run(); }}>{label}</MenuItem>;
          return (
            <>
              {item("pr", "Create draft PR", () => code.createPR(task, true), !patch || !!task.pr)}
              {task.pr?.url && item("eye", "Open PR", () => window.open(task.pr.url, "_blank", "noopener"))}
              {item("copy", "Copy patch", () => copy(patch, "Patch copied"), !patch)}
              {item("terminal", "Copy git apply command", () => copy(`git apply <<'BAJUUN_PATCH'\n${patch}BAJUUN_PATCH`, "git apply command copied"), !patch)}
              {item("download", "Download .patch", () => download(`bajuun-${task.id}.patch`, patch, "text/x-diff"), !patch)}
              {me && task.location !== "local" && item("check", "Apply changes to project", () => code.apply(task), !patch)}
              {item("fork", "Fork task", () => actions.fork(task))}
            </>
          );
        }}
      </Menu>
    </div>
  );
}

function FollowUp({ task }) {
  const { settings } = useApp();
  const code = useCode();
  const toast = useToast();
  const actions = useTaskActions();
  const [text, setText] = useState("");
  const attached = useAttachments();
  const { images, files, add } = attached;
  const busy = code.isBusy(task);
  const send = (e) => {
    e?.preventDefault();
    if (!text.trim() && !attached.count) return;
    if (code.follow(task, text.trim(), images, files)) toast("Queued: Mbunie AI will do this next");
    setText("");
    attached.clear();
  };
  return (
    <div className="mx-auto w-full max-w-3xl space-y-2 px-4 pb-4">
      {task.queue.map((q, i) => (
        <div key={i} className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-muted">
          <Icon name="queue" /><span className="min-w-0 flex-1 truncate">{q.text || q.files?.[0]?.name || "Image"}</span>
          <button className="icon-btn" onClick={() => code.unqueue(task, i)} aria-label="Remove from queue"><Icon name="x" /></button>
        </div>
      ))}
      <DropZone onFiles={add}>
      <form onSubmit={send} className="rounded-2xl border border-edge bg-panel p-3 focus-within:border-accent">
        <Thumbnails images={images} onRemove={attached.removeImage} />
        <FileChips files={files} onRemove={attached.removeFile} />
        <PromptArea rows="1" value={text} onChange={setText} onSubmit={send} onPaste={attached.onPaste} placeholder="Request changes or ask a follow-up" aria-label="Follow-up"
          commands={[{ name: "fork", desc: "Fork this task into a new one", icon: "fork", run: () => actions.fork(task) }]} />
        <div className="mt-2 flex items-center gap-2">
          <AddMenu up onFiles={add} />
          <small className="min-w-0 flex-1 truncate text-faint">
            {busy ? (taskStatus(task) === "waiting" ? "Waiting for your approval" : "Working… new messages are queued") : `${KIND_LABEL[task.kind === "review" ? "ask" : task.kind]} · ${PERMS[task.permissions] || settings.permissions}`}
          </small>
          {busy && <button type="button" className="btn text-danger" onClick={() => code.stop(task)}><Icon name="stop" />Stop</button>}
          <button className="btn btn-primary h-9 w-9 !rounded-full !p-0" aria-label={busy ? "Queue" : "Send"} title={busy ? "Queue for after this run" : "Send"} disabled={!text.trim() && !attached.count}><Icon name="send" /></button>
        </div>
      </form>
      </DropZone>
    </div>
  );
}

function Conversation({ task, onJump }) {
  const { models } = useApp();
  const code = useCode();
  const env = code.envById(task.envId);
  const version = selected(task);
  const scroller = useRef(null);
  const follow = useRef(true);
  const [away, setAway] = useState(false);
  useEffect(() => { follow.current = true; }, [task.id, task.sel]);
  useEffect(() => { if (follow.current) scroller.current.scrollTop = scroller.current.scrollHeight; });
  const chips = [
    ["folder", env.repo || env.name], ["branch", task.branch], ["cloud", LOCATIONS[task.location]],
    ["spark", `${models.find((m) => m.id === task.model)?.name || task.model} · ${EFFORTS[task.effort]}`], ["shield", PERMS[task.permissions]],
    ...(task.web ? [["globe", "Web search"]] : []), ...(task.attempts > 1 ? [["layers", `${task.attempts} attempts`]] : []),
  ];
  const parent = task.parent && code.byId(task.parent);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {task.versions.length > 1 && (
        <div className="flex gap-1 overflow-x-auto border-b border-line px-2">
          {task.versions.map((v, i) => (
            <button key={i} className={`tab flex shrink-0 items-center gap-1.5 ${i === (task.sel || 0) ? "tab-on" : ""}`} onClick={() => code.select(task, i)}>
              {["running", "waiting"].includes(versionStatus(v)) ? <Spinner /> : versionStatus(v) === "error" && <Icon name="warn" />}
              Version {i + 1} <DiffStat diffs={versionDiffs(v)} />
            </button>
          ))}
        </div>
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto"
        onScroll={(e) => { const el = e.currentTarget; const gap = el.scrollHeight - el.scrollTop - el.clientHeight; follow.current = gap < 140; setAway(gap > 200); }}>
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-4">
          <div className="flex flex-wrap gap-2">
            {chips.map(([icon, label]) => <span key={icon} className="flex max-w-full items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-xs text-muted"><Icon name={icon} className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{label}</span></span>)}
          </div>
          {task.goal && <div className="card flex gap-3 !p-4"><Icon name="target" className="h-4 w-4 shrink-0 text-accent" /><div><b className="font-medium">Goal mode</b><p className="text-muted">{task.goal}</p></div></div>}
          {task.parent && <p className="flex items-center gap-2 text-faint"><Icon name="fork" />Forked from {parent ? <Link to={`/task/${parent.id}`} className="text-accent">{parent.title}</Link> : "a deleted task"}</p>}
          {version.turns.map((turn, i) => <Turn key={`${task.id}:${task.sel}:${i}:${turn.start}`} task={task} version={version} turn={turn} index={i} onJump={onJump} />)}
        </div>
      </div>
      {away && <button className="btn rise mx-auto -mt-12 mb-2 !rounded-full bg-raised shadow-lg" onClick={() => scroller.current.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })}>↓ Latest</button>}
      <FollowUp key={task.id} task={task} />
    </div>
  );
}

export default function TaskPage() {
  const { id } = useParams();
  const { settings, saveSettings } = useApp();
  const code = useCode();
  const task = code.byId(id);
  const [tab, setTab] = useState("diff");
  const [jump, setJump] = useState(null);
  const [mobilePanel, setMobilePanel] = useState(false); // small screens show one side at a time
  const split = useRef(null);
  const busy = !!task && code.isBusy(task);

  // Tick the "Working for Xs" timers.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && busy && !overlayOpen()) code.stop(task); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const hasPanel = !!task && (task.kind === "code" || stats(versionDiffs(selected(task))).files > 0);
  const showPanel = settings.inspector !== false && hasPanel;
  const togglePanel = () => {
    if (matchMedia("(min-width: 1024px)").matches) saveSettings({ inspector: !showPanel });
    else setMobilePanel((v) => !v);
  };
  useEffect(() => {
    addEventListener("mbunie:panel", togglePanel);
    return () => removeEventListener("mbunie:panel", togglePanel);
  });

  if (!task) return <Navigate to="/code" replace />;

  const openFile = (path) => {
    setTab("diff");
    setJump({ path });
    if (matchMedia("(min-width: 1024px)").matches) saveSettings({ inspector: true });
    else setMobilePanel(true);
  };

  const drag = (e) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const box = split.current.getBoundingClientRect();
    let percent = settings.split;
    const move = (ev) => { percent = Math.min(75, Math.max(28, ((ev.clientX - box.left) / box.width) * 100)); split.current.style.setProperty("--left", `${percent}%`); };
    const up = () => { handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); saveSettings({ split: +percent.toFixed(1) }); };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <span className="truncate text-faint">{code.envById(task.envId).name}</span>
        <TaskActions task={task} onPanel={togglePanel} />
      </div>
      <div ref={split} style={{ "--left": `${settings.split}%` }} className="flex min-h-0 flex-1">
        <div className={`min-h-0 min-w-0 flex-col ${mobilePanel ? "hidden lg:flex" : "flex"} ${showPanel ? "w-full lg:w-[var(--left)]" : "w-full"}`}>
          <Conversation task={task} onJump={openFile} />
        </div>
        {showPanel && <div className="hidden w-1 shrink-0 cursor-col-resize bg-line hover:bg-accent lg:block" onPointerDown={drag} onDoubleClick={() => saveSettings({ split: 50 })} title="Drag to resize" />}
        <aside className={`min-h-0 min-w-0 flex-1 flex-col ${mobilePanel ? "flex" : "hidden"} ${showPanel ? "lg:flex" : "lg:hidden"}`}>
          <Inspector task={task} tab={tab} setTab={setTab} jump={jump} />
        </aside>
      </div>
    </div>
  );
}
