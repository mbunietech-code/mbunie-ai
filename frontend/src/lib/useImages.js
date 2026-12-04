import { useState } from "react";
import { useToast } from "../context/Toast";
import { readImage } from "./format";

const onlyImages = (list) => [...(list || [])].filter((f) => f.type.startsWith("image/"));

/** Images attached to a message that is being written. */
export default function useImages() {
  const [images, setImages] = useState([]);
  const toast = useToast();
  const add = async (files) => {
    for (const file of onlyImages(files)) {
      try { const image = await readImage(file); setImages((list) => [...list, image]); }
      catch (e) { toast(e.message); }
    }
  };
  const onPaste = (e) => {
    const files = onlyImages(e.clipboardData?.files);
    if (files.length) { e.preventDefault(); add(files); }
  };
  return { images, add, onPaste, remove: (i) => setImages((l) => l.filter((_, j) => j !== i)), clear: () => setImages([]) };
}
