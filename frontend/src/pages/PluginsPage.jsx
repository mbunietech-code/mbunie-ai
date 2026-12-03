import { useEffect, useState } from "react";
import { useApp } from "../context/App";
import { read, write } from "../lib/storage";
import Icon from "../components/Icon";
import Page from "../components/Page";

const KINDS = {
  skills: {
    title: "Skills", add: "Add skill",
    note: "Named instructions for the Code agent. Code tasks are not in this React app yet; chat does not use skills.",
    fields: [["name", "Name"], ["description", "When to use it"], ["instructions", "Instructions", true]],
    summary: (s) => s.description,
  },
  mcp: {
    title: "MCP servers", add: "Add server",
    note: "Saved in this browser only. The current server does not connect to MCP servers yet.",
    fields: [["name", "Name"], ["transport", "Transport (stdio or http)"], ["target", "Command or URL"]],
    summary: (m) => `${m.transport} · ${m.target}`,
  },
};

function Section({ kind, items, change }) {
  const { title, add, note, fields, summary } = KINDS[kind];
  const [draft, setDraft] = useState(null);

  const save = (e) => {
    e.preventDefault();
    change(draft.id ? items.map((x) => (x.id === draft.id ? draft : x))
      : [...items, { ...draft, id: Math.random().toString(36).slice(2, 10), enabled: true }]);
    setDraft(null);
  };

  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <button className="btn" onClick={() => setDraft(Object.fromEntries(fields.map(([k]) => [k, ""])))}><Icon name="plus" />{add}</button>
      </div>
      <p className="text-faint">{note}</p>
      {items.map((item) => (
        <div key={item.id} className="flex items-center gap-2 border-t border-line pt-3">
          <input type="checkbox" checked={!!item.enabled} aria-label={`Enable ${item.name}`}
            onChange={(e) => change(items.map((x) => (x.id === item.id ? { ...x, enabled: e.target.checked } : x)))} />
          <div className="min-w-0 flex-1"><b className="block truncate font-medium">{item.name}</b><small className="block truncate text-muted">{summary(item)}</small></div>
          <button className="icon-btn" aria-label="Edit" onClick={() => setDraft(item)}><Icon name="edit" /></button>
          <button className="icon-btn" aria-label="Remove" onClick={() => confirm(`Remove "${item.name}"?`) && change(items.filter((x) => x.id !== item.id))}><Icon name="trash" /></button>
        </div>
      ))}
      {draft && (
        <form onSubmit={save} className="space-y-2 border-t border-line pt-3">
          {fields.map(([key, label, long]) => {
            const Tag = long ? "textarea" : "input";
            return <Tag key={key} className="input" required placeholder={label} aria-label={label} rows={long ? 4 : undefined}
              value={draft[key]} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />;
          })}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn btn-primary">Save</button>
          </div>
        </form>
      )}
    </section>
  );
}

export default function PluginsPage() {
  const { keys } = useApp();
  const [plugins, setPlugins] = useState(() => ({ mcp: [], skills: [], ...read(keys.plugins, {}) }));
  useEffect(() => { write(keys.plugins, plugins); }, [keys, plugins]);
  return (
    <Page>
      {Object.keys(KINDS).map((kind) => (
        <Section key={kind} kind={kind} items={plugins[kind]} change={(items) => setPlugins((p) => ({ ...p, [kind]: items }))} />
      ))}
    </Page>
  );
}
