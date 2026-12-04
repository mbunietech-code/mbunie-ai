import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useApp } from "../context/App";
import { useToast } from "../context/Toast";
import { ago, number, percentLeft, short } from "../lib/format";
import { call } from "../lib/http";
import useCopy from "../lib/useCopy";
import FormModal, { Label } from "../components/FormModal";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Avatar, Badge, Menu, MenuItem, Meter, Modal, PageHeader, Stats, Switch, UsageBars } from "../components/ui";

function Used({ usage, bucket }) {
  if (usage.unlimited) return "∞";
  return <div className="w-28 space-y-1"><Meter percent={100 - percentLeft(bucket)} low={percentLeft(bucket) <= 15} /><small className="text-muted">{short(bucket.used)} / {short(bucket.limit)}</small></div>;
}

export default function AdminPage() {
  const { isAdmin } = useApp();
  const toast = useToast();
  const copy = useCopy();
  const [data, setData] = useState(null);
  const [plans, setPlans] = useState([]);
  const [query, setQuery] = useState("");
  const [limits, setLimits] = useState(null); // person whose limits are being edited
  const [temp, setTemp] = useState(null); // { user, password }

  const load = useCallback(() => call("/admin/users").then(setData).catch((e) => toast(e.message)), [toast]);
  useEffect(() => {
    if (!isAdmin) return;
    load();
    call("/plans").then((j) => setPlans(j.plans)).catch(() => {});
  }, [isAdmin, load]);

  if (!isAdmin) return <Navigate to="/chat" replace />;
  if (!data) return <Page><PageHeader title="Admin">Loading…</PageHeader></Page>;

  const run = async (path, body, done) => {
    try { const r = await call(path, body); if (done) toast(done); await load(); return r; }
    catch (e) { toast(e.message); }
  };
  const resetPassword = async (user) => {
    const r = await run("/admin/reset-password", { id: user.id });
    if (r) setTemp({ user, password: r.password });
  };
  const needle = query.trim().toLowerCase();
  const users = data.users.filter((u) => !needle || `${u.email} ${u.name}`.toLowerCase().includes(needle));
  const st = data.stats;

  return (
    <Page wide="max-w-6xl">
      <PageHeader title="Admin" actions={<input className="input" type="search" placeholder="Search people" aria-label="Search people" value={query} onChange={(e) => setQuery(e.target.value)} />}>
        People, tokens and usage. Superadmins: {st.superadmins.join(", ")}
      </PageHeader>
      <Stats items={[["People", number(st.users)], ["Active today", number(st.active_today)], ["Tokens today", number(st.tokens_today)], ["Tokens all time", number(st.tokens_total)]]} />
      <div className="card overflow-x-auto !p-0 pb-24">
        <table className="data-table">
          <thead><tr>{["Person", "Role", "Plan", "5-hour", "Weekly", "Last sign-in", "Status", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {!users.length && <tr><td colSpan="8" className="text-center text-faint">No people found</td></tr>}
            {users.map((u) => (
              <tr key={u.id} className={u.disabled ? "opacity-50" : ""}>
                <td><div className="flex items-center gap-2"><Avatar name={u.name} className="h-8 w-8 text-[11px]" /><div><b className="block font-medium">{u.name}</b><small className="text-faint">{u.email}</small></div></div></td>
                <td>{u.role === "superadmin" ? <Badge tone="running">Superadmin</Badge> : "Member"}</td>
                <td>{u.usage.plan}</td>
                <td><Used usage={u.usage} bucket={u.usage.five_hour} /></td>
                <td><Used usage={u.usage} bucket={u.usage.weekly} /></td>
                <td className="whitespace-nowrap">{u.last_login ? ago(u.last_login * 1000) : <span className="text-faint">never</span>}</td>
                <td>{u.disabled ? <Badge tone="error">Disabled</Badge> : u.verified ? <span className="text-muted">Active</span> : <Badge>Unconfirmed</Badge>}</td>
                <td>
                  {u.role !== "superadmin" && (
                    <div className="flex justify-end gap-1">
                      <button className="btn" onClick={() => setLimits(u)}><Icon name="gear" />Limits</button>
                      <Menu button={({ toggle }) => <button className="icon-btn" onClick={toggle} aria-label="More"><Icon name="down" /></button>}>
                        {(close) => (
                          <>
                            <MenuItem icon={u.disabled ? "check" : "x"} onClick={() => { close(); run("/admin/user", { id: u.id, disabled: !u.disabled }, u.disabled ? "Account enabled" : "Account disabled"); }}>{u.disabled ? "Enable account" : "Disable account"}</MenuItem>
                            <MenuItem icon="retry" onClick={() => { close(); if (confirm(`Give ${u.email} a new temporary password?`)) resetPassword(u); }}>Reset password</MenuItem>
                            <MenuItem icon="trash" className="text-danger" onClick={() => { close(); if (confirm(`Delete ${u.email} and all their usage? This cannot be undone.`)) run("/admin/delete", { id: u.id }, "Account deleted"); }}>Delete account</MenuItem>
                          </>
                        )}
                      </Menu>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {limits && (
        <FormModal title={`Limits for ${limits.name}`} onClose={() => setLimits(null)} extra={<UsageBars usage={limits.usage} />}
          initial={{ plan: limits.usage.plan_id, five: limits.five_hour_limit || "", week: limits.weekly_limit || "", reset: false }}
          onSubmit={(v) => run("/admin/user", { id: limits.id, plan: v.plan, five_hour_limit: +v.five || 0, weekly_limit: +v.week || 0, reset_usage: v.reset }, "Limits updated")}>
          {(bind, check) => (
            <>
              <Label text="Plan"><select className="input" {...bind("plan")}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {short(p.five_hour)} / 5h · {short(p.weekly)} / week</option>)}</select></Label>
              <div className="grid gap-3 sm:grid-cols-2">
                <Label text="Custom 5-hour limit"><input className="input" type="number" min="0" step="1000" placeholder="plan default" {...bind("five")} /></Label>
                <Label text="Custom weekly limit"><input className="input" type="number" min="0" step="1000" placeholder="plan default" {...bind("week")} /></Label>
              </div>
              <label className="flex items-center gap-3"><Switch {...check("reset")} />Reset usage now (gives back the full 5-hour and weekly limits)</label>
            </>
          )}
        </FormModal>
      )}
      {temp && (
        <Modal title={`New password for ${temp.user.name}`} onClose={() => setTemp(null)}>
          <p className="text-muted">Give this temporary password to {temp.user.email}. They can change it in Profile.</p>
          <pre className="select-all rounded-lg bg-raised p-3 font-mono">{temp.password}</pre>
          <div className="flex justify-end gap-2"><button className="btn" onClick={() => copy(temp.password)}><Icon name="copy" />Copy</button><button className="btn btn-primary" onClick={() => setTemp(null)}>Done</button></div>
        </Modal>
      )}
    </Page>
  );
}
