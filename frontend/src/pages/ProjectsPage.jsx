import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";
import API from "../lib/api";
import { addDeviceProject } from "../lib/projects";
import { projectFiles } from "../lib/zip";
import Icon from "../components/Icon";
import Page from "../components/Page";

export default function ProjectsPage() {
  const { me, saveSettings } = useApp();
  const code = useCode();
  const toast = useToast();
  const allowed = !!me?.can_code;
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(""); // non-empty while adding a project
  const [repo, setRepo] = useState({ url: "", name: "", branch: "" });
  const [picked, setPicked] = useState(null); // chosen on this device, not yet added
  const uploading = useRef(null); // AbortController of the running upload

  const load = useCallback(() => API.loadProjects().then(setProjects).catch((e) => { setProjects([]); setError(e.message); }), []);
  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  /** A new project becomes an environment and is selected for the next task. */
  const ready = async (project) => {
    const env = code.addProject(project);
    saveSettings({ envId: env.id, branch: env.branches[0] });
    toast(`Project "${project.name}" is ready`, { label: "New task", run: () => { location.hash = "#/code"; } });
    await load();
  };

  if (!allowed) {
    return <Page><p className="text-muted">{me ? "Your account cannot use Code projects. Ask the administrator." : "Start the Mbunie AI server and sign in to manage projects."}</p></Page>;
  }

  const add = async (work) => {
    uploading.current = null;
    setError("");
    try {
      await ready(await work());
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

  const pickZip = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setPicked({ name: file.name.replace(/\.zip$/i, ""), detail: `${(file.size / 1048576).toFixed(1)} MB`, file });
  };

  const pickFolder = (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setError("");
    setPicked({ name: files[0].webkitRelativePath.split("/")[0], detail: `${projectFiles(files).length.toLocaleString()} files`, files });
  };

  const upload = async () => {
    const controller = new AbortController();
    uploading.current = controller;
    const { signal } = controller;
    // After a cancel, late progress from this upload is ignored.
    const show = (text) => { if (!signal.aborted) setProgress(text); };
    setError("");
    show(picked.file ? "Uploading…" : "Packing files…");
    try {
      const project = await addDeviceProject(picked.file ? { zip: picked.file } : { folder: picked.files }, show, signal);
      if (!project) return;
      setPicked(null);
      setProgress("");
      await ready(project);
    } catch (e) {
      if (signal.aborted) return;
      setProgress("");
      setError(e.message);
    }
  };

  /** The X: forgets the choice, and stops the upload if one is running. */
  const cancel = () => {
    if (uploading.current) {
      uploading.current.abort();
      uploading.current = null;
      setProgress("");
    }
    setPicked(null);
    setError("");
  };
  const cloning = progress.startsWith("Cloning"); // the server cannot stop a clone once started

  const field = (key, placeholder, required = false) => (
    <input className="input" placeholder={placeholder} aria-label={placeholder} required={required} value={repo[key]}
      onChange={(e) => setRepo((r) => ({ ...r, [key]: e.target.value }))} />
  );

  return (
    <Page>
      <form onSubmit={clone} className="card space-y-3">
        <div className="flex min-h-8 items-center justify-between gap-2">
          <h2 className="font-semibold">Add from a repository</h2>
          {!progress && Object.values(repo).some(Boolean) && (
            <button type="button" className="icon-btn" aria-label="Cancel" title="Cancel"
              onClick={() => { setRepo({ url: "", name: "", branch: "" }); setError(""); }}><Icon name="x" /></button>
          )}
        </div>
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
        {picked && (
          <div className="rise space-y-3 rounded-lg border border-edge bg-raised p-3">
            <div className="flex items-center gap-2">
              <Icon name={picked.file ? "clip" : "folder"} />
              <div className="min-w-0 flex-1">
                <b className="block truncate font-medium">{picked.name}</b>
                <small className="text-muted">{picked.detail}</small>
              </div>
              <button type="button" className="icon-btn" onClick={cancel} aria-label="Cancel" title="Cancel"><Icon name="x" /></button>
            </div>
            <button type="button" className="btn btn-primary w-full" onClick={upload} disabled={!!progress}>
              {progress && !cloning ? progress : "Add project"}
            </button>
          </div>
        )}
      </section>

      {progress && (cloning || !picked) && <p role="status" className="animate-pulse text-muted">{progress}</p>}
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
