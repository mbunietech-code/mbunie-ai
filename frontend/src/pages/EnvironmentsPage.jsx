import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";
import { uid } from "../lib/format";
import FormModal, { Label } from "../components/FormModal";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { PageHeader, Switch } from "../components/ui";

export default function EnvironmentsPage() {
  const { me, settings, saveSettings } = useApp();
  const code = useCode();
  const toast = useToast();
  const [editing, setEditing] = useState(null);
  const create = () => setEditing({ isNew: true, env: { id: `env-${uid()}`, name: "", repo: "", branches: ["main"], setup: "", internet: false, agents: "" } });

  const remove = (env) => {
    if (code.data.envs.length === 1) return toast("Keep at least one environment");
    if (!confirm(`Delete the environment "${env.name}"?`)) return;
    code.removeEnv(env.id);
    if (settings.envId === env.id) saveSettings({ envId: code.data.envs[0].id });
  };
  const save = (v) => {
    const branches = v.branches.split(",").map((b) => b.trim()).filter(Boolean);
    code.saveEnv({ ...v, branches: branches.length ? branches : ["main"] });
  };
  const row = (icon, text, mono) => <p className="flex min-w-0 items-center gap-2 text-muted"><Icon name={icon} className="h-4 w-4 shrink-0" /><span className={`truncate ${mono ? "font-mono text-xs" : ""}`}>{text}</span></p>;

  return (
    <Page wide="max-w-3xl">
      <PageHeader title="Environments" actions={<>
        {me && <Link to="/projects" className="btn btn-primary"><Icon name="download" />Add project</Link>}
        <button className="btn" onClick={create}><Icon name="plus" />New environment</button>
      </>}>
        A repository plus everything the agent needs to work on it: setup script, internet access and project instructions (AGENTS.md).
      </PageHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        {code.data.envs.map((e) => (
          <div key={e.id} className="card min-w-0 space-y-2 !p-4">
            <h3 className="flex items-center gap-2 font-semibold"><Icon name="folder" />{e.name}</h3>
            {row("code", e.repo || "No repository")}
            {row("branch", e.branches.join(", "))}
            {row("terminal", e.setup || "No setup script", true)}
            {row("globe", `Internet access ${e.internet ? "on" : "off"}`)}
            {e.agents && row("book", "Has project instructions")}
            <div className="flex justify-end gap-1">
              <button className="icon-btn" aria-label="Edit" onClick={() => setEditing({ env: e })}><Icon name="edit" /></button>
              <button className="icon-btn" aria-label="Delete" onClick={() => remove(e)}><Icon name="trash" /></button>
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <FormModal title={editing.isNew ? "New environment" : "Edit environment"} submit={editing.isNew ? "Create" : "Save"}
          initial={{ ...editing.env, branches: editing.env.branches.join(", ") }} onClose={() => setEditing(null)} onSubmit={save}>
          {(bind, check) => (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Label text="Name"><input className="input" required placeholder="my-app" {...bind("name")} /></Label>
                <Label text="Repository"><input className="input" placeholder="Empty = new folder, or /path/to/folder" {...bind("repo")} /></Label>
              </div>
              <Label text="Branches" hint="comma separated, first one is the default"><input className="input" {...bind("branches")} /></Label>
              <Label text="Setup script" hint="runs before each task"><textarea className="input font-mono" rows="2" placeholder="npm install" {...bind("setup")} /></Label>
              <Label text="Project instructions (AGENTS.md)" hint="conventions, commands, things to avoid"><textarea className="input" rows="3" placeholder="Use pnpm. Run 'pnpm test' before finishing." {...bind("agents")} /></Label>
              <label className="flex items-center gap-3"><Switch {...check("internet")} />Allow internet access while the agent works</label>
            </>
          )}
        </FormModal>
      )}
    </Page>
  );
}
