import { SKIP_DIRS } from "./zip";

const fileOf = (entry) => new Promise((resolve, reject) => entry.file(resolve, reject));

async function childrenOf(dir) {
  const reader = dir.createReader();
  const all = [];
  // The browser returns a folder's entries in batches until an empty one.
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) return all;
    all.push(...batch);
  }
}

async function walk(entry, path, out) {
  if (entry.isFile) {
    const file = await fileOf(entry);
    file.relativePath = path;
    out.push(file);
  } else {
    for (const child of await childrenOf(entry)) {
      if (!(child.isDirectory && SKIP_DIRS.has(child.name))) await walk(child, `${path}/${child.name}`, out);
    }
  }
}

/** Sorts a drop into folders (each a list of files) and loose files. */
export async function readDrop(dataTransfer) {
  // Entries must be taken before the first await: the browser empties the drop data afterwards.
  const items = [...dataTransfer.items].filter((i) => i.kind === "file").map((i) => ({ entry: i.webkitGetAsEntry?.(), file: i.getAsFile() }));
  const folders = [], files = [];
  for (const { entry, file } of items) {
    if (entry?.isDirectory) {
      const inside = [];
      await walk(entry, entry.name, inside);
      folders.push(inside);
    } else if (file) files.push(file);
  }
  return { folders, files };
}
