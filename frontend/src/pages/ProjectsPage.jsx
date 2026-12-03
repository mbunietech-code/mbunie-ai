import { useCallback, useEffect, useState } from "react";
import { useApp } from "../context/App";
import { useToast } from "../context/Toast";
import API from "../lib/api";
import { zipFolder } from "../lib/zip";
import Icon from "../components/Icon";
import Page from "../components/Page";

export default function ProjectsPage() {
  const { me } = useApp();
  const toast = useToast();
  const allowed = !!me?.can_code;
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(""); // non-empty while adding a project
  const [repo, setRepo] = useState({ url: "", name: "", branch: "" });

  const load = useCallback(() => API.loadProjects().then(setProjects).catch((e) => { setProjects([]); setError(e.message); }), []);
  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  if (!allowed) {
    return <Page><p className="text-muted">{me ? "Your account cannot use Code projects. Ask the administrator." : "Start the Mbunie AI server and sign in to manage projects."}</p></Page>;
  }

  const add = async (work) => {
    setError("");
    try {
      const project = await work();
      toast(`Project "${project.name}" is ready`);
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setProgress("");
    }
  };

  const clone = async (e) => {
    e.preventDefault();
    setProgress("Cloning… big repositories can take a minute");
    const ok = await add(() => API.cloneProject({ url: repo.url.trim(), name: repo.name.trim(), branch: repo.branch.trim() }));
    if (ok) setRepo({ url: "", name: "", branch: "" });
  };

  const upload = (name, makeBlob) => add(async () => {
    const blob = await makeBlob();
    return API.uploadProject(name, blob, (f) => setProgress(`Uploading… ${Math.round(f * 100)}%`));
  });

  const pickZip = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setProgress("Uploading…");
    upload(file.name.replace(/\.zip$/i, ""), async () => file);
  };

  const pickFolder = (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setProgress("Packing files…");
    upload(files[0].webkitRelativePath.split("/")[0], () => zipFolder(files, (percent) => setProgress(`Packing files… ${percent}%`)));
  };

  const field = (key, placeholder, required = false) => (
    <input className="input" placeholder={placeholder} aria-label={placeholder} required={required} value={repo[key]}
      onChange={(e) => setRepo((r) => ({ ...r, [key]: e.target.value }))} />
  );

  return (
    <Page>
      <form onSubmit={clone} className="card space-y-3">
        <h2 className="font-semibold">Add from a repository</h2>
        {field("url", "https://github.com/user/project.git", true)}
        <div className="grid gap-3 sm:grid-cols-2">{field("name", "Project name (optional)")}{field("branch", "Branch (optional)")}</div>
        <button className="btn btn-primary" disabled={!!progress}>Clone</button>
      </form>

      <section className="card space-y-3">
        <h2 className="font-semibold">Add from this device</h2>
        <div className="flex flex-wrap gap-2">
          <label className={`btn cursor-pointer ${progress ? "pointer-events-none opacity-50" : ""}`}>
            <Icon name="folder" />Choose folder<input type="file" className="sr-only" webkitdirectory="" multiple onChange={pickFolder} />
          </label>
          <label className={`btn cursor-pointer ${progress ? "pointer-events-none opacity-50" : ""}`}>
            <Icon name="clip" />Choose .zip<input type="file" className="sr-only" accept=".zip,application/zip" onChange={pickZip} />
          </label>
        </div>
        <p className="text-faint">node_modules, build output and virtual environments are left out of folders.</p>
      </section>

      {progress && <p role="status" className="animate-pulse text-muted">{progress}</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}

      <h2 className="pt-2 text-xs font-medium text-faint">Your projects</h2>
      {projects === null && <p className="text-muted">Loading…</p>}
      {projects?.length === 0 && <p className="text-muted">No projects yet.</p>}
      {projects?.map((p) => (
        <div key={p.path} className="card !p-4">
          <b className="flex items-center gap-2 font-medium"><Icon name="folder" />{p.name}</b>
          <small className="mt-1 block break-all font-mono text-faint">{p.path}</small>
          <small className="text-muted">{p.git ? `Branches: ${p.branches.join(", ")}` : "Not a git repository"}</small>
        </div>
      ))}
    </Page>
  );
}
