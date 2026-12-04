import { useRef, useState } from "react";
import { useToast } from "../context/Toast";
import { MAX_CHARS, readTextFile } from "./attachments";
import { readImage, short } from "./format";
import { pathOf } from "./zip";

/** Images and text files attached to a Code message that is being written. */
export default function useAttachments() {
  const [images, setImages] = useState([]);
  const [files, setFiles] = useState([]);
  const current = useRef(files);
  current.current = files;
  const toast = useToast();

  const add = async (list) => {
    for (const file of list) {
      try {
        if (file.type.startsWith("image/") && file.type !== "image/svg+xml") {
          const image = await readImage(file);
          setImages((l) => [...l, image]);
          continue;
        }
        const item = await readTextFile(file, pathOf(file));
        const others = current.current.filter((f) => f.name !== item.name);
        if (others.reduce((n, f) => n + f.text.length, item.text.length) > MAX_CHARS) {
          throw new Error(`${item.name} does not fit: attached files are limited to ${short(MAX_CHARS)} characters. Upload a folder or .zip instead.`);
        }
        current.current = [...others, item];
        setFiles(current.current);
      } catch (e) {
        toast(e.message);
      }
    }
  };

  return {
    images, files, add,
    count: images.length + files.length,
    onPaste(e) {
      const pasted = [...(e.clipboardData?.files || [])];
      if (pasted.length) { e.preventDefault(); add(pasted); }
    },
    removeImage: (i) => setImages((l) => l.filter((_, j) => j !== i)),
    removeFile: (i) => setFiles((l) => l.filter((_, j) => j !== i)),
    clear() { setImages([]); setFiles([]); },
  };
}
