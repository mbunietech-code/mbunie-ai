import { useApp } from "../context/App";
import { percentLeft, resetText, short } from "../lib/format";

function Limit({ label, bucket, idle }) {
  const left = percentLeft(bucket);
  return (
    <div>
      <div className="flex justify-between gap-3">
        <b className="font-medium">{label}</b>
        <span className="text-muted">{short(Math.max(0, bucket.limit - bucket.used))} of {short(bucket.limit)} left</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised">
        <div className={`h-full ${left <= 15 ? "bg-danger" : "bg-brand"}`} style={{ width: `${100 - left}%` }} />
      </div>
      <small className="text-faint">{resetText(bucket.resets_at, idle)}</small>
    </div>
  );
}

export default function SettingsPage() {
  const { me, settings, saveSettings } = useApp();
  const usage = me?.usage;
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
        {me && (
          <section className="card space-y-4">
            <div><h2 className="text-base font-semibold">{me.user.name}</h2><p className="text-muted">{me.user.email}</p></div>
            {!usage || usage.unlimited ? <p>Unlimited usage</p> : (
              <>
                <Limit label="5-hour limit" bucket={usage.five_hour} idle="Starts with your next message" />
                <Limit label="Weekly limit" bucket={usage.weekly} />
              </>
            )}
          </section>
        )}
        <section className="card space-y-4">
          <label className="block space-y-1.5">
            <span className="font-medium">Theme</span>
            <select className="input" value={settings.theme} onChange={(e) => saveSettings({ theme: e.target.value })}>
              <option value="system">System</option><option value="dark">Dark</option><option value="light">Light</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="font-medium">Custom instructions</span>
            <textarea className="input" rows="4" value={settings.instructions} onChange={(e) => saveSettings({ instructions: e.target.value })} placeholder="How should Mbunie AI answer you?" />
          </label>
          <label className="block space-y-1.5">
            <span className="font-medium">Memory (one fact per line)</span>
            <textarea className="input" rows="4" value={settings.memory.join("\n")}
              onChange={(e) => saveSettings({ memory: e.target.value.split("\n") })}
              onBlur={() => saveSettings({ memory: settings.memory.map((x) => x.trim()).filter(Boolean) })} />
          </label>
          <p className="text-faint">Changes are saved automatically in this browser.</p>
        </section>
      </div>
    </div>
  );
}
