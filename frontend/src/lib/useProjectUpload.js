import { useRef, useState } from "react";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";
import { addDeviceProject } from "./projects";

/** Uploads a folder or .zip as a project and selects it for the next task. */
export default function useProjectUpload() {
  const { me, saveSettings } = useApp();
  const code = useCode();
  const toast = useToast();
  const [progress, setProgress] = useState(""); // non-empty while uploading
  const running = useRef(null);

  const upload = async (source) => {
    if (!me) return toast("Sign in to the Mbunie AI server to upload folders.");
    if (running.current) return toast("Wait for the current upload to finish.");
    const controller = new AbortController();
    running.current = controller;
    const show = (text) => { if (!controller.signal.aborted) setProgress(text); };
    try {
      const project = await addDeviceProject(source, show, controller.signal);
      if (!project || controller.signal.aborted) return;
      const env = code.addProject(project);
      saveSettings({ envId: env.id, branch: env.branches[0] });
      toast(`Project "${project.name}" added and selected`);
    } catch (e) {
      if (!controller.signal.aborted) toast(e.message);
    } finally {
      if (running.current === controller) { running.current = null; setProgress(""); }
    }
  };
  const cancel = () => { running.current?.abort(); running.current = null; setProgress(""); };

  return { progress, upload, cancel };
}
