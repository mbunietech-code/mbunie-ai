import API from "./api";
import { pathOf, projectFiles, zipFolder } from "./zip";

/** Uploads a .zip as a new project. A name that is already taken gets a number added. */
export async function uploadZip(name, blob, onProgress, signal) {
  for (let n = 1; ; n++) {
    try {
      return await API.uploadProject(n === 1 ? name : `${name}-${n}`, blob, onProgress, signal);
    } catch (e) {
      if (n >= 9 || !/already exists/i.test(e.message)) throw e;
    }
  }
}

/** `source` is { zip: File } or { folder: File[] }. `show` receives progress text. Resolves to null if cancelled. */
export async function addDeviceProject(source, show, signal) {
  let name, blob = source.zip;
  if (blob) name = blob.name.replace(/\.zip$/i, "");
  else {
    if (!projectFiles(source.folder).length) throw new Error("That folder has no files to upload.");
    name = pathOf(source.folder[0]).split("/")[0];
    show("Packing files…");
    blob = await zipFolder(source.folder, (p) => show(`Packing files… ${p}%`));
  }
  if (signal.aborted) return null;
  show("Uploading…");
  return uploadZip(name, blob, (f) => show(f < 1 ? `Uploading… ${Math.round(f * 100)}%` : "Unpacking on the server…"), signal);
}
