/* What Nova, Baju and Gao have learned: pages read during web searches, and data added here. */
import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useApp } from "../context/App";
import { useToast } from "../context/Toast";
import { ago, number, short } from "../lib/format";
import { call } from "../lib/http";
import { Label } from "../components/FormModal";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Badge, PageHeader, Spinner, Stats } from "../components/ui";

const KINDS = { wikipedia: "Wikipedia", web: "Web", page: "Page", note: "Your text", news: "News", auto: "Web", site: "Website" };
const TABS = { site: ["layers", "Whole website"], url: ["globe", "One page"], topic: ["review", "Learn a topic"], text: ["edit", "Your own text"] };
const EMPTY = { site: "", name: "", pages: 80, url: "", topic: "", title: "", text: "" };

function AddData({ onAdded }) {
  const toast = useToast();
  const [tab, setTab] = useState("site");
  const [v, setV] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bind = (key) => ({ value: v[key], onChange: (e) => setV((x) => ({ ...x, [key]: e.target.value })) });

  const submit = async (e) => {
    e.preventDefault();
    const body = tab === "site" ? { site: v.site, name: v.name, pages: +v.pages || 80 }
      : tab === "url" ? { url: v.url } : tab === "topic" ? { topic: v.topic } : { title: v.title, text: v.text };
    setBusy(true);
    setError("");
    try {
      const { learned } = await call("/admin/knowledge/learn", body);
      toast(`Learned ${learned.length} source${learned.length === 1 ? "" : "s"} (${learned.reduce((n, x) => n + x.passages, 0)} passages)`);
      setV(EMPTY);
      onAdded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const loadFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1048576) return toast("That file is larger than 2 MB.");
    const text = await file.text();
    setV((x) => ({ ...x, text, title: x.title || file.name.replace(/\.\w+$/, "") }));
  };

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Add data</h2>
      <div className="flex flex-wrap gap-1">
        {Object.entries(TABS).map(([k, [icon, label]]) => <button type="button" key={k} onClick={() => { setTab(k); setError(""); }} className={`pill ${tab === k ? "!border-accent bg-soft text-accent" : ""}`}><Icon name={icon} className="h-3.5 w-3.5" />{label}</button>)}
      </div>
      <form onSubmit={submit} className="space-y-3">
        {tab === "site" && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Label text="Website"><input className="input" required placeholder="https://mt.co.tz" {...bind("site")} /></Label>
              <Label text="Company or site name"><input className="input" placeholder="e.g. Mbunietech" {...bind("name")} /></Label>
            </div>
            <Label text="Pages to read (at most)"><input className="input" type="number" min="1" max="300" {...bind("pages")} /></Label>
            <p className="text-faint">Reads every page of the site it can reach (respecting robots.txt) and replaces what was stored before for that site. It can take a few minutes.</p>
          </>
        )}
        {tab === "url" && <Label text="Web page"><input className="input" required placeholder="https://example.com/article" {...bind("url")} /></Label>}
        {tab === "topic" && <><Label text="Topic"><input className="input" required placeholder="e.g. Tanzania tourism 2026" {...bind("topic")} /></Label><p className="text-faint">Mbunie AI searches the web and reads the best pages about it.</p></>}
        {tab === "text" && (
          <>
            <Label text="Title"><input className="input" placeholder="e.g. Mbunietech services and prices" {...bind("title")} /></Label>
            <Label text="Text"><textarea className="input" rows="6" required placeholder="Paste facts, prices, policies, FAQs…" {...bind("text")} /></Label>
            <label className="btn cursor-pointer"><Icon name="file" />Load a .txt or .md file<input type="file" className="sr-only" accept=".txt,.md,.csv,.json,text/plain" onChange={loadFile} /></label>
          </>
        )}
        {error && <p role="alert" className="text-danger">{error}</p>}
        <div className="flex justify-end">
          <button className="btn btn-primary" disabled={busy}>{busy ? <><Spinner />{tab === "text" ? "Saving…" : tab === "site" ? "Reading the website… (a few minutes)" : "Reading…"}</> : <><Icon name="plus" />Add to knowledge</>}</button>
        </div>
      </form>
    </section>
  );
}

export default function KnowledgePage() {
  const { isAdmin } = useApp();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [query, setQuery] = useState("");

  const load = useCallback(() => call(`/admin/knowledge${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`).then(setData).catch((e) => toast(e.message)), [query, toast]);
  useEffect(() => {
    if (!isAdmin) return;
    const timer = setTimeout(load, 300);
    return () => clearTimeout(timer);
  }, [isAdmin, load]);

  if (!isAdmin) return <Navigate to="/chat" replace />;
  if (!data) return <Page><PageHeader title="Knowledge">Loading…</PageHeader></Page>;

  const forget = async (id) => {
    if (!confirm("Forget this source? Answers will no longer use it.")) return;
    try { await call("/admin/knowledge/delete", { id }); toast("Forgotten"); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <Page wide="max-w-5xl">
      <PageHeader title="Knowledge">Data Nova, Baju and Gao use to answer, even without internet. It grows by itself when people search the web{!data.auto_learn && " (automatic learning is off)"}, and you can add your own here.</PageHeader>
      <Stats items={[["Sources", number(data.stats.documents)], ["Passages", number(data.stats.passages)], ["Text", `${short(data.stats.characters)} chars`], ["Web search", data.brave ? "Whole web" : "Wikipedia + news"]]} />
      <AddData onAdded={load} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Learned so far</h2>
        <input className="input !w-auto" type="search" placeholder="Search knowledge" aria-label="Search knowledge" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="card overflow-x-auto !p-0">
        <table className="data-table">
          <thead><tr>{["Source", "Type", "Added", "By", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {!data.docs.length && <tr><td colSpan="5" className="text-center text-faint">Nothing learned yet. Turn on Search in Chat, or add data above.</td></tr>}
            {data.docs.map((d) => (
              <tr key={d.id}>
                <td className="max-w-md"><b className="block truncate font-medium">{d.title}</b>{/^https?:/.test(d.url) && <a className="block truncate text-xs text-accent" href={d.url} target="_blank" rel="noopener noreferrer">{d.url.replace(/^https?:\/\/(www\.)?/, "")}</a>}</td>
                <td><Badge>{KINDS[d.kind] || d.kind}</Badge></td>
                <td className="whitespace-nowrap">{ago(d.added * 1000)}</td>
                <td>{d.added_by === "auto" ? "Web search" : d.added_by}</td>
                <td><button className="icon-btn" aria-label="Forget" title="Forget" onClick={() => forget(d.id)}><Icon name="trash" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Page>
  );
}
