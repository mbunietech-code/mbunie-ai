import { Link } from "react-router-dom";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";
import { download, duration, short } from "../lib/format";
import { read } from "../lib/storage";
import { ATTEMPTS, EFFORTS, LOCATIONS, PERMS } from "../lib/tasks";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Field, PageHeader, Section, Select, Switch } from "../components/ui";

function Usage() {
  const { keys } = useApp();
  const code = useCode();
  const usage = read(keys.usage, []);
  const days = [...Array(7)].map((_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (6 - i));
    const rows = usage.filter((u) => u.at >= d.getTime() && u.at < d.getTime() + 86400000);
    return { label: d.toLocaleDateString(undefined, { weekday: "short" }), runs: rows.length, tokens: rows.reduce((s, u) => s + u.tokens, 0) };
  });
  const max = Math.max(1, ...days.map((d) => d.tokens));
  const totals = [["Tasks", code.data.tasks.length], ["Runs", usage.length], ["Tokens (est.)", short(usage.reduce((s, u) => s + u.tokens, 0))], ["Model time", duration(usage.reduce((s, u) => s + u.ms, 0))]];
  return (
    <Section title="Usage on this device">
      <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">{totals.map(([l, v]) => <div key={l}><b className="block text-lg">{v}</b><small className="text-faint">{l}</small></div>)}</div>
      <div className="flex h-32 items-end gap-2 p-5">
        {days.map((d, i) => (
          <div key={i} title={`${d.runs} runs · ${d.tokens} tokens`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className="w-full max-w-10 rounded-t bg-brand" style={{ height: `${(d.tokens / max) * 100}%` }} />
            <small className="text-faint">{d.label}</small>
          </div>
        ))}
      </div>
    </Section>
  );
}

export default function SettingsPage() {
  const { me, settings, saveSettings, models, codeModel, canCode } = useApp();
  const code = useCode();
  const toast = useToast();
  const pick = (key, options, number) => <Select options={options} value={settings[key]} onChange={(v) => saveSettings({ [key]: number ? +v : v })} />;

  const notifications = (on) => {
    saveSettings({ notify: on });
    if (on && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
  };

  return (
    <Page>
      <PageHeader title="Settings">{me ? "Preferences for your account on this device." : "Everything is stored in this browser."}</PageHeader>
      <Section title="General">
        <Field label="Notifications" hint="Notify me when a task finishes or needs approval while Mbunie AI is in the background"><Switch label="Notifications" checked={settings.notify} onChange={notifications} /></Field>
        <Field label="Theme, instructions and memory" hint="How Mbunie AI looks and answers"><Link to="/personalization" className="btn">Personalization</Link></Field>
      </Section>
      {canCode && (
        <Section title="Agent defaults">
          <Field label="Model"><Select options={Object.fromEntries(models.map((m) => [m.id, m.name]))} value={codeModel || ""} onChange={(model) => saveSettings({ model })} /></Field>
          <Field label="Reasoning effort" hint="Higher is slower but more thorough">{pick("effort", EFFORTS)}</Field>
          <Field label="Parallel attempts" hint="Run several agents on the same task and compare versions">{pick("attempts", ATTEMPTS, true)}</Field>
          <Field label="Run location" hint="Local edits your files directly; Worktree isolates each task; Cloud runs remotely">{pick("location", LOCATIONS)}</Field>
          <Field label="Permissions" hint="What the agent may do without asking">{pick("permissions", PERMS)}</Field>
          <Field label="Web search" hint="Let the agent look up documentation online"><Switch label="Web search" checked={settings.web} onChange={(web) => saveSettings({ web })} /></Field>
        </Section>
      )}
      <Usage />
      {canCode && (
        <Section title="Data">
          <Field label="Export" hint="Download all tasks as JSON">
            <button className="btn" onClick={() => download(`bajuun-tasks-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(code.data.tasks, null, 2), "application/json")}><Icon name="download" />Export</button>
          </Field>
          <Field label="Delete all tasks" hint="This cannot be undone">
            <button className="btn text-danger" onClick={() => { if (confirm("Delete all tasks permanently? This cannot be undone.")) { code.clear(); toast("All tasks deleted"); } }}><Icon name="trash" />Delete</button>
          </Field>
        </Section>
      )}
    </Page>
  );
}
