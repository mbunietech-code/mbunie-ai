import { useEffect, useState } from "react";
import { useApp } from "../context/App";
import { uid } from "../lib/format";
import { read, write } from "../lib/storage";
import FormModal, { Label } from "../components/FormModal";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Field, PageHeader, Section, Switch } from "../components/ui";

const KINDS = {
  mcp: {
    title: "MCP servers", add: "Add server", icon: "plug", empty: "No MCP servers yet. Add one like github, postgres or filesystem.",
    blank: { name: "", transport: "stdio", target: "" }, summary: (m) => `${m.transport} · ${m.target}`,
    form: (bind) => (
      <>
        <Label text="Name"><input className="input" required placeholder="github" {...bind("name")} /></Label>
        <Label text="Transport"><select className="input" {...bind("transport")}><option value="stdio">stdio (local command)</option><option value="http">HTTP (URL)</option></select></Label>
        <Label text="Command or URL"><input className="input font-mono" required placeholder="npx -y @modelcontextprotocol/server-github" {...bind("target")} /></Label>
      </>
    ),
  },
  skills: {
    title: "Skills", add: "Add skill", icon: "book", empty: "No skills yet. A skill is a named set of instructions, for example \"Deploy to my server\".",
    blank: { name: "", description: "", instructions: "" }, summary: (s) => s.description,
    form: (bind) => (
      <>
        <Label text="Name"><input className="input" required placeholder="deploy-server" {...bind("name")} /></Label>
        <Label text="When to use it"><input className="input" required placeholder="When I ask to deploy the app to my server" {...bind("description")} /></Label>
        <Label text="Instructions"><textarea className="input" rows="5" required placeholder={"1. Run the tests\n2. Build with npm run build\n3. Restart the service"} {...bind("instructions")} /></Label>
      </>
    ),
  },
};

export default function IntegrationsPage() {
  const { keys } = useApp();
  const [data, setData] = useState(() => ({ mcp: [], skills: [], ...read(keys.plugins, {}) }));
  const [editing, setEditing] = useState(null); // { kind, item }
  useEffect(() => { write(keys.plugins, data); }, [keys, data]);

  const change = (kind, fn) => setData((d) => ({ ...d, [kind]: fn(d[kind]) }));
  const save = (kind, item) => change(kind, (list) => (item.id ? list.map((x) => (x.id === item.id ? item : x)) : [...list, { ...item, id: uid(), enabled: true }]));

  return (
    <Page wide="max-w-3xl">
      <PageHeader title="Integrations">Extend Mbunie AI with MCP servers (external tools and services) and skills (reusable instructions). Enabled ones are sent to the agent with every task.</PageHeader>
      {Object.entries(KINDS).map(([kind, k]) => (
        <Section key={kind} title={k.title} actions={<button className="btn" onClick={() => setEditing({ kind, item: k.blank })}><Icon name="plus" />{k.add}</button>}>
          {!data[kind].length && <p className="px-5 py-3.5 text-faint">{k.empty}</p>}
          {data[kind].map((item) => (
            <Field key={item.id} label={<span className="flex items-center gap-2"><Icon name={k.icon} />{item.name}</span>} hint={<span className="block truncate">{k.summary(item)}</span>}>
              <div className="flex items-center gap-1">
                <Switch label={`Enable ${item.name}`} checked={item.enabled} onChange={(enabled) => change(kind, (l) => l.map((x) => (x.id === item.id ? { ...x, enabled } : x)))} />
                <button className="icon-btn" aria-label="Edit" onClick={() => setEditing({ kind, item })}><Icon name="edit" /></button>
                <button className="icon-btn" aria-label="Remove" onClick={() => confirm(`Remove "${item.name}"?`) && change(kind, (l) => l.filter((x) => x.id !== item.id))}><Icon name="trash" /></button>
              </div>
            </Field>
          ))}
        </Section>
      ))}
      {editing && (
        <FormModal title={editing.item.id ? `Edit ${editing.item.name}` : KINDS[editing.kind].add} initial={editing.item}
          onClose={() => setEditing(null)} onSubmit={(v) => save(editing.kind, v)}>
          {KINDS[editing.kind].form}
        </FormModal>
      )}
    </Page>
  );
}
