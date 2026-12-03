const SKIP = new Set(["node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", ".cache", "target", ".gradle", ".idea"]);

/** Zips a folder chosen in the browser. The zip library is only downloaded when this is used. */
export async function zipFolder(files, onPercent) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const file of files) {
    if (!file.webkitRelativePath.split("/").slice(1, -1).some((dir) => SKIP.has(dir))) zip.file(file.webkitRelativePath, file);
  }
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 3 } },
    (m) => onPercent(Math.round(m.percent)));
}
