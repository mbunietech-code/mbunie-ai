export const SKIP_DIRS = new Set(["node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".cache", "target", ".gradle", ".idea"]);

/** Path of a file inside the chosen folder. Dropped files carry `relativePath`, picked ones `webkitRelativePath`. */
export const pathOf = (file) => file.relativePath || file.webkitRelativePath || file.name;

export const projectFiles = (files) => files.filter((f) => !pathOf(f).split("/").slice(1, -1).some((dir) => SKIP_DIRS.has(dir)));

/** Zips a folder chosen in the browser. The zip library is only downloaded when this is used. */
export async function zipFolder(files, onPercent) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const file of projectFiles(files)) zip.file(pathOf(file), file);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 3 } },
    (m) => onPercent(Math.round(m.percent)));
}
