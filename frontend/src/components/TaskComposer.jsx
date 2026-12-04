import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import useAttachments from "../lib/useAttachments";
import useProjectUpload from "../lib/useProjectUpload";
import { uid } from "../lib/format";
import { ATTEMPTS, EFFORTS, LOCATIONS, PERMS } from "../lib/tasks";
import AddMenu from "./AddMenu";
import { Thumbnails } from "./Attachments";
import DropZone from "./DropZone";
import FileChips from "./FileChips";
import FormModal, { Label } from "./FormModal";
import Icon from "./Icon";
import ModelPicker from "./ModelPicker";
import PromptArea from "./PromptArea";
import { Select, Spinner } from "./ui";

const TARGETS = { base: "Against base branch", uncommitted: "Uncommitted changes", commit: "A specific commit", pr: "A pull request" };

function Pill({ icon, title, ...props }) {
  return <label className="pill" title={title}><Icon name={icon} className="h-3.5 w-3.5" /><Select {...props} aria-label={title} className="max-w-40 cursor-pointer truncate bg-transparent outline-none" /></label>;
}

/** Writes a new task. `review` turns it into the code review form. */
export default function TaskComposer({ text, setText, placeholder, review }) {
  const { me, isAdmin, settings, saveSettings, models, codeModel } = useApp();
  const code = useCode();
  const navigate = useNavigate();
  const attached = useAttachments();
  const { images, files, add } = attached;
  const project = useProjectUpload();
  const [pathForm, setPathForm] = useState(false);
  const [goalOn, setGoalOn] = useState(false);
  const [criteria, setCriteria] = useState("");
  const [target, setTarget] = useState("base");
  const area = useRef(null);
  const env = code.envById(settings.envId);
  const branches = env.branches.length ? env.branches : ["main"];

  const submit = (kind) => {
    const prompt = text.trim() || (review ? TARGETS[target] : "");
    if (project.progress) return; // the task would start in the previous project
    if (!prompt && !attached.count) return area.current.focus();
    const task = code.start(prompt, kind, {
      images,
      files,
      extra: review ? `Review target: ${TARGETS[target]}` : "",
      goal: kind === "code" && goalOn ? criteria.trim() || "The task is fully complete and all tests pass" : "",
    });
    attached.clear();
    setText("");
    navigate(`/task/${task.id}`);
  };

  const pickEnv = (id) => {
    if (id === "__add") return navigate("/projects");
    saveSettings({ envId: id, branch: code.envById(id).branches[0] || "main" });
  };

  const openPath = ({ path }) => {
    const repo = path.trim().replace(/(.)\/+$/, "$1");
    let env = code.data.envs.find((e) => e.repo === repo);
    if (!env) {
      env = { id: `env-${uid()}`, name: repo.split("/").pop() || repo, repo, branches: ["main"], setup: "", internet: false, agents: "" };
      code.saveEnv(env);
    }
    saveSettings({ envId: env.id, branch: env.branches[0] });
  };

  const toggle = (on) => `pill ${on ? "!border-accent bg-soft text-accent" : ""}`;

  return (
    <div className="space-y-2">
      <DropZone onFiles={add} onProject={me ? project.upload : undefined}>
      <form onSubmit={(e) => { e.preventDefault(); submit(review ? "review" : "code"); }} className="rounded-2xl border border-edge bg-panel p-3 text-left focus-within:border-accent">
        <Thumbnails images={images} onRemove={attached.removeImage} />
        <FileChips files={files} onRemove={attached.removeFile} />
        {project.progress && (
          <div role="status" className="mb-2 flex items-center gap-2 rounded-lg border border-edge bg-raised px-3 py-2">
            <Spinner /><span className="min-w-0 flex-1">{project.progress}</span>
            <button type="button" className="icon-btn" onClick={project.cancel} aria-label="Cancel upload" title="Cancel upload"><Icon name="x" /></button>
          </div>
        )}
        {review && <Select options={TARGETS} value={target} onChange={setTarget} className="input mb-2 !w-auto" aria-label="What to review" />}
        <PromptArea ref={area} rows="3" autoFocus value={text} onChange={setText} onPaste={attached.onPaste} placeholder={placeholder} aria-label="Task"
          onSubmit={() => submit(review ? "review" : "code")}
          commands={review ? [] : [{ name: "goal", desc: "Toggle Goal mode with success criteria", icon: "target", run: () => setGoalOn((v) => !v) }]} />
        {goalOn && !review && (
          <label className="mt-2 block space-y-1 rounded-lg border border-line bg-raised p-3">
            <span className="flex flex-wrap items-center gap-2"><Icon name="target" />Success criteria <small className="text-faint">Mbunie AI keeps working until these are met</small></span>
            <textarea rows="2" autoFocus value={criteria} onChange={(e) => setCriteria(e.target.value)} className="input" placeholder="e.g. All tests pass and the page works on a 375px screen" />
          </label>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <AddMenu onFiles={add} onProject={me ? project.upload : undefined} onPath={isAdmin ? () => setPathForm(true) : undefined} />
          <Pill icon="folder" title="Environment" value={env.id} onChange={pickEnv}
            options={{ ...Object.fromEntries(code.data.envs.map((e) => [e.id, e.name])), ...(me ? { __add: "+ Add project…" } : {}) }} />
          <Pill icon="branch" title="Branch" value={branches.includes(settings.branch) ? settings.branch : branches[0]}
            onChange={(branch) => saveSettings({ branch })} options={Object.fromEntries(branches.map((b) => [b, b]))} />
          <Pill icon="cloud" title="Where the agent runs" value={settings.location} onChange={(location) => saveSettings({ location })} options={LOCATIONS} />
          <span className="flex-1" />
          {review ? <button className="btn btn-primary" disabled={!!project.progress}>Start review</button> : (
            <>
              <button type="button" className="btn" disabled={!!project.progress} onClick={() => submit("ask")}>Ask</button>
              <button className="btn btn-primary" disabled={!!project.progress}>Code</button>
            </>
          )}
        </div>
      </form>
      </DropZone>
      <p className="text-center text-xs text-faint">
        {me ? "Press Add, or drag a folder, .zip or files onto the box. Uploaded folders are copied to the server." : "Press Add or drag files onto the box. Sign in to upload folders."}
      </p>
      {pathForm && (
        <FormModal title="Open a folder on the server" submit="Use folder" initial={{ path: "" }} onClose={() => setPathForm(false)} onSubmit={openPath}>
          {(bind) => <Label text="Folder path" hint="on the computer that runs Mbunie AI"><input className="input font-mono" required pattern="\s*/.*" title="Start the path with /" placeholder="/home/you/my-app" {...bind("path")} /></Label>}
        </FormModal>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ModelPicker models={models} value={codeModel} onChange={(model) => saveSettings({ model })} up={false} />
        <Pill icon="brain" title="Reasoning effort" value={settings.effort} onChange={(effort) => saveSettings({ effort })} options={EFFORTS} />
        {!review && <Pill icon="layers" title="Parallel attempts" value={settings.attempts} onChange={(n) => saveSettings({ attempts: +n })} options={ATTEMPTS} />}
        <Pill icon="shield" title="Permissions" value={settings.permissions} onChange={(permissions) => saveSettings({ permissions })} options={PERMS} />
        <button type="button" className={toggle(settings.web)} aria-pressed={settings.web} onClick={() => saveSettings({ web: !settings.web })}><Icon name="globe" className="h-3.5 w-3.5" />Web search</button>
        {!review && <button type="button" className={toggle(goalOn)} aria-pressed={goalOn} onClick={() => setGoalOn((v) => !v)}><Icon name="target" className="h-3.5 w-3.5" />Goal</button>}
      </div>
    </div>
  );
}
