/* One exchange of a task: the request, then the agent's plan, work log, approvals, answer and changes. */
import { useState } from "react";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";
import { duration } from "../lib/format";
import { KIND_LABEL, stats, versionDiffs } from "../lib/tasks";
import useCopy from "../lib/useCopy";
import useTaskActions from "../lib/useTaskActions";
import FileChips from "./FileChips";
import Icon from "./Icon";
import Markdown from "./Markdown";
import { DiffStat, Spinner } from "./ui";

function Request({ task, turn, index }) {
  const code = useCode();
  const toast = useToast();
  const [draft, setDraft] = useState(null);
  const edit = () => (code.isBusy(task) ? toast("Stop the task before editing a message") : setDraft(turn.prompt));
  const save = () => { if (draft.trim()) { code.resend(task, index, draft.trim()); setDraft(null); } };
  return (
    <div className="group flex flex-col items-end gap-2">
      <small className="text-faint">{KIND_LABEL[turn.kind]}</small>
      {turn.images?.length > 0 && <div className="flex flex-wrap justify-end gap-2">{turn.images.map((img, i) => <img key={i} src={img.url} alt={img.name} className="max-h-40 rounded-lg" />)}</div>}
      <FileChips files={turn.files} className="justify-end" />
      {draft !== null ? (
        <div className="w-full space-y-2">
          <textarea className="input" rows="3" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setDraft(null); } }} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <small className="mr-auto text-faint">Later messages in this version will be replaced</small>
            <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={save}>Save & resend</button>
          </div>
        </div>
      ) : turn.prompt && (
        <div className="flex max-w-[90%] items-start gap-1">
          <button className="icon-btn md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100" onClick={edit} aria-label="Edit message" title="Edit message"><Icon name="edit" /></button>
          <div className="whitespace-pre-wrap break-words rounded-2xl bg-raised px-4 py-2.5 leading-6">{turn.prompt}</div>
        </div>
      )}
    </div>
  );
}

function Plan({ items, live }) {
  return (
    <div className="card !p-4">
      <div className="mb-2 flex items-center gap-2"><Icon name="list" /><b className="font-medium">Plan</b><span className="text-faint">{items.filter((p) => p.status === "done").length} of {items.length} done</span></div>
      <ul className="space-y-1.5">
        {items.map((p, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center">
              {p.status === "done" ? <Icon name="check" className="h-4 w-4 text-ok" /> : p.status === "in_progress" && live ? <Spinner /> : <span className="h-2 w-2 rounded-full border border-edge" />}
            </span>
            <div className={`md min-w-0 !leading-5 ${p.status === "done" ? "text-muted" : ""}`}><Markdown text={p.text} bare /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WorkLog({ turn }) {
  const code = useCode();
  const live = turn.status === "running";
  const elapsed = duration((turn.end || Date.now()) - turn.start);
  const open = live || !!turn.open;
  return (
    <div>
      <button className="flex items-center gap-1 text-muted hover:text-ink" disabled={live} aria-expanded={open} onClick={() => code.setOpen(turn, !turn.open)}>
        <span className={live ? "animate-pulse" : ""}>{live ? "Working" : "Worked"} for {elapsed}</span>
        {!live && turn.steps.length > 0 && <Icon name={open ? "down" : "chev"} className="h-3.5 w-3.5" />}
      </button>
      {open && turn.steps.length > 0 && (
        <ol className="mt-2 space-y-2 border-l border-edge pl-4">
          {turn.steps.map((s, i) => (
            <li key={i} className={`min-w-0 text-muted ${live && i === turn.steps.length - 1 && !turn.text ? "animate-pulse" : ""}`}>
              <div className="md !leading-6"><Markdown text={s.text} bare /></div>
              {s.cmd && <code className="mt-1 block truncate rounded bg-raised px-2 py-1 font-mono text-xs">$ {s.cmd}</code>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Approval({ task, approval: a }) {
  const code = useCode();
  const toast = useToast();
  if (a.state !== "pending") {
    return (
      <p className="flex min-w-0 items-center gap-2 text-faint">
        <Icon name={a.state === "allowed" ? "check" : "x"} />{a.state === "allowed" ? "Allowed" : "Denied"}: {a.action}
        <code className="truncate font-mono text-xs">{a.detail}</code>
      </p>
    );
  }
  const always = () => { code.approve(task, a.id, "always"); toast("Commands are now auto-approved in this task"); };
  return (
    <div className="card space-y-3 !border-accent !p-4">
      <p className="flex items-center gap-2"><Icon name="shield" className="h-4 w-4 text-accent" /><b className="font-medium">Mbunie AI wants to {a.action}</b></p>
      {a.detail && <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-raised p-3 font-mono text-xs">{a.detail}</pre>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => code.approve(task, a.id, "allow")}>Allow</button>
        <button className="btn" onClick={always}>Always allow in this task</button>
        <button className="btn text-danger" onClick={() => code.approve(task, a.id, "deny")}>Deny</button>
      </div>
    </div>
  );
}

export default function Turn({ task, version, turn, index, onJump }) {
  const { models } = useApp();
  const actions = useTaskActions();
  const code = useCode();
  const copy = useCopy();
  const live = turn.status === "running";
  const last = index === version.turns.length - 1;
  const files = (last ? versionDiffs(version) : turn.diffs || []).filter((f) => !f.discarded);
  const waiting = turn.approvals.some((a) => a.state === "pending");
  return (
    <>
      <Request task={task} turn={turn} index={index} />
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <img src="/assets/logo-mark.png" alt="" className="h-6 w-6 object-contain" /><b className="font-medium">Mbunie AI</b>
          <span className="text-faint">{models.find((m) => m.id === task.model)?.name || task.model}</span>
        </div>
        {turn.plan?.length > 0 && <Plan items={turn.plan} live={live} />}
        {(turn.steps.length > 0 || live) && <WorkLog turn={turn} />}
        {turn.approvals.map((a) => <Approval key={a.id} task={task} approval={a} />)}
        {turn.text && <Markdown text={turn.text} />}
        {live && !waiting && !turn.text && !turn.steps.length && <p className="animate-pulse text-muted">Thinking…</p>}
        {turn.error && <p className="flex items-center gap-2 text-danger"><Icon name="warn" />{turn.error}</p>}
        {!live && stats(files).files > 0 && (
          <div className="card !p-2">
            <div className="flex justify-between gap-2 px-2 py-1"><span>{files.length} file{files.length === 1 ? "" : "s"} changed</span><DiffStat diffs={files} /></div>
            {files.map((f) => (
              <button key={f.path} onClick={() => onJump(f.path)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-hover">
                <Icon name="file" /><span className="min-w-0 flex-1 truncate font-mono text-xs">{f.path}</span><DiffStat diffs={[f]} />
              </button>
            ))}
          </div>
        )}
        {!live && (turn.text || turn.error) && (
          <div className="flex gap-1 text-faint">
            <button className="icon-btn" onClick={() => copy(turn.text)} aria-label="Copy" title="Copy"><Icon name="copy" /></button>
            {last && <button className="icon-btn" onClick={() => code.resend(task, index)} aria-label="Retry" title="Retry"><Icon name="retry" /></button>}
            <button className="icon-btn" onClick={() => actions.fork(task, index)} aria-label="Fork" title="Fork a new task from here"><Icon name="fork" /></button>
          </div>
        )}
      </div>
    </>
  );
}
