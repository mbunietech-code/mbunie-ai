import { useRef } from "react";
import Icon from "./Icon";

export function Thumbnails({ images, onRemove }) {
  if (!images.length) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-2">
      {images.map((img, i) => (
        <div key={i} className="relative">
          <img src={img.url} alt={img.name} className="h-16 w-16 rounded-lg object-cover" />
          <button type="button" aria-label="Remove image" onClick={() => onRemove(i)} className="absolute -right-1.5 -top-1.5 rounded-full bg-raised p-0.5">
            <Icon name="x" className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function AttachButton({ onFiles }) {
  const picker = useRef(null);
  return (
    <>
      <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(e) => { onFiles([...e.target.files]); e.target.value = ""; }} />
      <button type="button" className="icon-btn" onClick={() => picker.current.click()} aria-label="Attach images" title="Attach images"><Icon name="clip" /></button>
    </>
  );
}
