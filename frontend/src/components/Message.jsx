import { lazy, memo, Suspense, useState } from "react";
import { useChatActions } from "../context/App";
import { useToast } from "../context/Toast";
import Icon from "./Icon";
import { ModelAvatar } from "./ModelPicker";

// Markdown and code highlighting are large: they load with the first reply.
const Markdown = lazy(() => import("./Markdown"));

const sourceLabel = (s) => {
  if (s.kind === "memory") return "Knowledge";
  if (s.kind === "note") return "Note";
  try { return new URL(s.url).hostname.replace(/^www\./, ""); } catch { return "your knowledge"; }
};

function Message({ chatId, message: m, index, isLast, model }) {
  const chatActions = useChatActions();
  const toast = useToast();
  const [draft, setDraft] = useState(null);
  const copy = () => navigator.clipboard?.writeText(m.content).then(() => toast("Copied"), () => toast("Could not copy"));

  if (m.role === "user") {
    if (draft !== null) {
      const save = () => { if (draft.trim()) { chatActions.edit(chatId, index, draft.trim()); setDraft(null); } };
      return (
        <div className="space-y-2">
          <textarea className="input" rows="3" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={save}>Send</button>
          </div>
        </div>
      );
    }
    return (
      <div className="rise group flex flex-col items-end gap-2">
        {m.images?.length > 0 && (
          <div className="flex flex-wrap justify-end gap-2">
            {m.images.map((img, i) => <img key={i} src={img.url} alt={img.name || "image"} className="max-h-48 rounded-lg" />)}
          </div>
        )}
        <div className="flex max-w-[85%] items-start gap-1">
          <button className="icon-btn md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100" onClick={() => setDraft(m.content)} aria-label="Edit message"><Icon name="edit" /></button>
          {m.content && <div className="whitespace-pre-wrap break-words rounded-2xl bg-raised px-4 py-2.5 leading-6">{m.content}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="rise flex gap-3">
      <img src="/assets/logo-mark.png" alt="Mbunie AI" className="mt-0.5 h-7 w-7 shrink-0 object-contain" />
      <div className="min-w-0 flex-1 space-y-3">
        {m.content ? (
          <Suspense fallback={<p className="whitespace-pre-wrap leading-7">{m.content}</p>}><Markdown text={m.content} /></Suspense>
        ) : m.streaming && <p className="animate-pulse text-muted">{m.status || "Thinking"}…</p>}
        {m.sources?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {m.sources.map((s) => {
              const link = /^https?:/.test(s.url || "");
              const Tag = link ? "a" : "span";
              return (
                <Tag key={s.n} {...(link ? { href: s.url, target: "_blank", rel: "noopener" } : {})} className="max-w-60 truncate rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-muted">
                  <b className="mr-1.5 text-accent">{s.n}</b>{s.title}<span className="ml-1.5 text-faint">{sourceLabel(s)}</span>
                </Tag>
              );
            })}
          </div>
        )}
        {m.error && <p className="text-danger">{m.error}</p>}
        {!m.streaming && (
          <div className="flex items-center gap-1 text-faint">
            {m.content && <button className="icon-btn" onClick={copy} aria-label="Copy"><Icon name="copy" /></button>}
            {isLast && <button className="icon-btn" onClick={() => chatActions.regenerate(chatId)} aria-label="Regenerate"><Icon name="retry" /></button>}
            {model && <span className="ml-1 flex items-center gap-1.5 text-xs"><ModelAvatar model={model} className="h-4 w-4 text-[9px]" />{model.name}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(Message, (a, b) => a.message === b.message && a.index === b.index && a.isLast === b.isLast
  && a.chatId === b.chatId && a.model?.id === b.model?.id && a.model?.name === b.model?.name);
