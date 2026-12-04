import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { initials, percentLeft, resetText, short } from "../lib/format";
import { stats } from "../lib/tasks";

/** True while a dialog or menu is open: page-wide shortcuts such as Esc leave the key to it. */
export const overlayOpen = () => !!document.querySelector("[data-overlay]");

function useEscape(close) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      latest.current();
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
}

export function Modal({ title, onClose, children, className = "max-w-lg" }) {
  useEscape(onClose);
  const box = useRef(null);
  useEffect(() => {
    if (!box.current.contains(document.activeElement)) box.current.querySelector("input,textarea,select,button")?.focus();
  }, []);
  return createPortal(
    <div data-overlay className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 sm:items-center"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}
        className={`rise w-full space-y-4 rounded-2xl border border-edge bg-panel p-5 shadow-2xl ${className}`}>
        {title && <h2 className="text-lg font-semibold">{title}</h2>}
        {children}
      </div>
    </div>,
    document.body,
  );
}

function MenuBody({ close, className, children }) {
  useEscape(close);
  return <div data-overlay role="menu" className={`rise absolute z-40 min-w-52 rounded-xl border border-edge bg-panel p-1.5 shadow-2xl ${className}`}>{children}</div>;
}

/** A button that opens a floating panel. `children` is a function receiving close(). */
export function Menu({ button, children, className = "right-0 top-full mt-1", wrapper = "relative" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => { if (!ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  return (
    <div ref={ref} className={wrapper}>
      {button({ open, toggle: () => setOpen((o) => !o) })}
      {open && <MenuBody close={() => setOpen(false)} className={className}>{children(() => setOpen(false))}</MenuBody>}
    </div>
  );
}

export function MenuItem({ icon, children, className = "", ...props }) {
  return (
    <button type="button" role="menuitem" {...props} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-hover disabled:opacity-40 ${className}`}>
      {icon && <Icon name={icon} />}{children}
    </button>
  );
}

export function Switch({ checked, onChange, label }) {
  return (
    <input type="checkbox" role="switch" aria-label={label} checked={!!checked} onChange={(e) => onChange(e.target.checked)} className="switch" />
  );
}

export function Badge({ tone = "", children, ...props }) {
  const tones = { running: "bg-soft text-accent", error: "bg-danger/15 text-danger", "": "bg-raised text-muted" };
  return <span {...props} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone] ?? tones[""]}`}>{children}</span>;
}

export function TaskBadge({ status }) {
  const [label, tone] = { running: ["Working", "running"], waiting: ["Needs approval", "running"], error: ["Failed", "error"], stopped: ["Stopped", ""] }[status] || [];
  return label ? <Badge tone={tone}>{label}</Badge> : null;
}

export function DiffStat({ diffs }) {
  const s = stats(diffs);
  if (!s.files) return null;
  return <span className="whitespace-nowrap font-mono text-xs"><span className="text-ok">+{s.added}</span> <span className="text-danger">−{s.removed}</span></span>;
}

export function Spinner() {
  return <span className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent" />;
}

export function Avatar({ name, className = "h-9 w-9 text-xs" }) {
  return <span className={`grid shrink-0 place-items-center rounded-full bg-brand font-semibold text-white ${className}`}>{initials(name)}</span>;
}

export function PageHeader({ title, children, actions }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children && <p className="mt-1 text-muted">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, actions, children }) {
  return (
    <section className="card !p-0">
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="font-semibold">{title}</h2>{actions}
        </div>
      )}
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children, column }) {
  return (
    <div className={`flex gap-3 px-5 py-3.5 ${column ? "flex-col" : "flex-wrap items-center justify-between"}`}>
      {(label || hint) && <div className="min-w-0 flex-1 basis-48"><div className="font-medium">{label}</div>{hint && <small className="text-faint">{hint}</small>}</div>}
      {children}
    </div>
  );
}

export function Select({ options, value, onChange, className = "input !w-auto", ...props }) {
  return (
    <select {...props} value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      {Object.entries(options).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
    </select>
  );
}

export function Stats({ items }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(([label, value]) => <div key={label} className="card !p-4"><small className="text-faint">{label}</small><b className="block text-xl font-semibold">{value}</b></div>)}
    </div>
  );
}

export function Meter({ percent, low }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-raised">
      <div className={`h-full ${low ? "bg-danger" : "bg-brand"}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** The 5-hour window and the weekly allowance. */
export function UsageBars({ usage }) {
  if (!usage || usage.unlimited) return <p><b className="font-medium">Unlimited</b> <span className="text-muted">· Superadmin</span></p>;
  const rows = [["5-hour limit", usage.five_hour, "Starts with your next message"], ["Weekly limit", usage.weekly, ""]];
  return (
    <div className="w-full space-y-3">
      {rows.map(([label, bucket, idle]) => {
        const left = percentLeft(bucket);
        return (
          <div key={label} className="space-y-1">
            <div className="flex justify-between gap-3"><b className="font-medium">{label}</b><span className="text-muted">{short(Math.max(0, bucket.limit - bucket.used))} of {short(bucket.limit)} left</span></div>
            <Meter percent={100 - left} low={left <= 15} />
            <small className="text-faint">{resetText(bucket.resets_at, idle, usage.timezone)}</small>
          </div>
        );
      })}
    </div>
  );
}
