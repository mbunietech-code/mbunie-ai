import { useState } from "react";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { uid } from "../lib/format";
import { DAYS, nextRun, SCHEDULES } from "../lib/tasks";
import FormModal, { Label } from "../components/FormModal";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { PageHeader, Switch } from "../components/ui";

export default function AutomationsPage() {
  const { settings } = useApp();
  const code = useCode();
  const [editing, setEditing] = useState(null); // { auto, isNew }
  const create = () => setEditing({ isNew: true, auto: { id: uid(), name: "", prompt: "", envId: code.envById(settings.envId).id, kind: "code", schedule: "daily", time: "09:00", day: 1, enabled: true, created: Date.now() } });
  const options = (map) => Object.entries(map).map(([k, l]) => <option key={k} value={k}>{l}</option>);
  return (
    <Page wide="max-w-3xl">
      <PageHeader title="Automations" actions={<button className="btn btn-primary" onClick={create}><Icon name="plus" />New automation</button>}>
        Recurring tasks, like checking for bugs or reviewing new changes. They run while Mbunie AI is open.
      </PageHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        {code.data.autos.map((a) => (
          <div key={a.id} className="card space-y-2 !p-4">
            <h3 className="flex items-center gap-2 font-semibold"><Icon name="clock" />{a.name}</h3>
            <p className="text-muted">{code.envById(a.envId).name}</p>
            <p className="text-muted">{SCHEDULES[a.schedule]}{a.schedule !== "hourly" && ` at ${a.time}`}{a.schedule === "weekly" && ` on ${DAYS[a.day]}`}</p>
            <p className="text-faint">{a.enabled ? `Next: ${new Date(nextRun(a, a.lastRun || a.created)).toLocaleString()}` : "Paused"}</p>
            <div className="flex items-center gap-1 pt-1">
              <Switch label="Enabled" checked={a.enabled} onChange={(on) => code.toggleAutomation(a, on)} />
              <span className="flex-1" />
              <button className="btn" onClick={() => code.runAutomation(a)}><Icon name="play" />Run now</button>
              <button className="icon-btn" aria-label="Edit" onClick={() => setEditing({ auto: a })}><Icon name="edit" /></button>
              <button className="icon-btn" aria-label="Delete" onClick={() => confirm("Delete this automation?") && code.removeAutomation(a.id)}><Icon name="trash" /></button>
            </div>
          </div>
        ))}
        <button className="grid min-h-32 place-items-center rounded-xl border border-dashed border-edge text-muted hover:bg-hover" onClick={create}>
          <span className="flex items-center gap-2"><Icon name="plus" />Create an automation</span>
        </button>
      </div>
      {editing && (
        <FormModal title={editing.isNew ? "New automation" : "Edit automation"} submit={editing.isNew ? "Create" : "Save"} initial={editing.auto}
          onClose={() => setEditing(null)} onSubmit={(v) => code.saveAutomation({ ...v, day: +v.day })}>
          {(bind) => (
            <>
              <Label text="Name"><input className="input" required placeholder="Nightly bug check" {...bind("name")} /></Label>
              <Label text="Instructions"><textarea className="input" rows="3" required placeholder="Run the test suite, find failing tests and fix them" {...bind("prompt")} /></Label>
              <div className="grid gap-3 sm:grid-cols-2">
                <Label text="Environment"><select className="input" {...bind("envId")}>{code.data.envs.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Label>
                <Label text="Type"><select className="input" {...bind("kind")}>{options({ code: "Code", ask: "Ask", review: "Review" })}</select></Label>
                <Label text="Schedule"><select className="input" {...bind("schedule")}>{options(SCHEDULES)}</select></Label>
                <Label text="Time"><input className="input" type="time" {...bind("time")} /></Label>
              </div>
              <Label text="Day (weekly)"><select className="input" {...bind("day")}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Label>
            </>
          )}
        </FormModal>
      )}
    </Page>
  );
}
