import { useState } from "react";
import { useToast } from "../context/Toast";
import { readDrop } from "../lib/drop";

const hasFiles = (e) => e.dataTransfer.types.includes("Files");

/** Accepts dragged files. With `onProject`, a folder or .zip becomes a project; everything else is attached. */
export default function DropZone({ onFiles, onProject, children }) {
  const toast = useToast();
  const [over, setOver] = useState(false);

  const drop = async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setOver(false);
    try {
      const { folders, files } = await readDrop(e.dataTransfer);
      const zips = onProject ? files.filter((f) => /\.zip$/i.test(f.name)) : [];
      const projects = [...folders.map((folder) => ({ folder })), ...zips.map((zip) => ({ zip }))];
      if (projects.length && !onProject) toast("Add folders from the Tasks page. Files can be dropped here.");
      else if (projects.length > 1) toast("Drop one folder or .zip at a time.");
      else if (projects.length) onProject(projects[0]);
      const loose = files.filter((f) => !zips.includes(f));
      if (loose.length) onFiles(loose);
    } catch {
      toast("Could not read what was dropped. Use the Add button instead.");
    }
  };

  return (
    <div className="relative"
      onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={drop}>
      {children}
      {over && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-accent bg-panel/95 p-3 text-center font-medium text-accent">
          {onProject ? "Drop a folder, a .zip or files" : "Drop files to attach them"}
        </div>
      )}
    </div>
  );
}
