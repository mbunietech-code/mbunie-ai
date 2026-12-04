import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useApp } from "../context/App";
import { useToast } from "../context/Toast";
import { short } from "../lib/format";
import { call } from "../lib/http";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Badge, PageHeader } from "../components/ui";

export default function UpgradePage() {
  const { me } = useApp();
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [sent, setSent] = useState({}); // plan name -> "sending" | "sent"
  useEffect(() => { if (me) call("/plans").then(setInfo).catch((e) => toast(e.message)); }, [!me, toast]);
  if (!me) return <Navigate to="/chat" replace />;
  if (!info) return <Page><PageHeader title="Upgrade plan">Loading plans…</PageHeader></Page>;
  const current = me.usage?.plan_id;

  const request = async (plan) => {
    setSent((s) => ({ ...s, [plan]: "sending" }));
    try { toast((await call("/upgrade", { plan })).message); setSent((s) => ({ ...s, [plan]: "sent" })); }
    catch (e) { toast(e.message); setSent((s) => ({ ...s, [plan]: "" })); }
  };

  return (
    <Page wide="max-w-4xl">
      <PageHeader title="Upgrade plan">
        {me.usage?.unlimited ? "You have unlimited use." : <>You are on the <b>{me.usage?.plan}</b> plan.</>} Each plan gives tokens every 5 hours and every week (the week resets on Tuesday). Choose a plan and we will get in touch to activate it.
      </PageHeader>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {info.plans.map((p) => (
          <div key={p.id} className={`card flex flex-col gap-3 ${p.id === "pro" ? "!border-accent" : ""}`}>
            <div className="flex items-center justify-between gap-2"><h3 className="text-lg font-semibold">{p.name}</h3>{(p.id === current || p.id === "pro") && <Badge tone="running">{p.id === current ? "Current plan" : "Popular"}</Badge>}</div>
            <b className="text-2xl">{p.price}</b>
            <small className="text-muted">{short(p.five_hour)} / 5 hours · {short(p.weekly)} / week</small>
            <ul className="flex-1 space-y-1.5">{(p.features || []).map((f) => <li key={f} className="flex gap-2"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-ok" />{f}</li>)}</ul>
            {p.id === current || p.id === "free" ? <button className="btn" disabled>{p.id === current ? "Current plan" : "Included"}</button>
              : info.email_enabled ? <button className="btn btn-primary" disabled={!!sent[p.name]} onClick={() => request(p.name)}>{sent[p.name] === "sent" ? "Request sent" : `Request ${p.name}`}</button>
              : <a className="btn btn-primary" href={`mailto:${info.support_email}?subject=${encodeURIComponent(`Upgrade to ${p.name}`)}`}>Contact us</a>}
          </div>
        ))}
      </div>
      <p className="text-center text-muted">Questions? Email <a className="text-accent" href={`mailto:${info.support_email}`}>{info.support_email}</a></p>
    </Page>
  );
}
