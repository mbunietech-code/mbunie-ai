import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/App";
import { useToast } from "../context/Toast";
import { readImage } from "../lib/format";
import Icon from "./Icon";

export default function Composer({ text, setText, busy, onSend, onStop }) {
  const { me, models, chatModel, settings, saveSettings } = useApp();
  const toast = useToast();
  const [images, setImages] = useState([]);
  const area = useRef(null);
  const picker = useRef(null);

  useEffect(() => {
    const el = area.current;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  const addImages = async (files) => {
    for (const file of files) {
      try { const image = await readImage(file); setImages((list) => [...list, image]); }
      catch (e) { toast(e.message); }
    }
  };
  const imageFiles = (list) => [...(list || [])].filter((f) => f.type.startsWith("image/"));

  const submit = (e) => {
    e?.preventDefault();
    if (busy || (!text.trim() && !images.length)) return;
    onSend(text.trim(), images);
    setImages([]);
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-edge bg-panel p-3 focus-within:border-accent">
      {images.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {images.map((img, i) => (
            <div key={i} className="relative">
              <img src={img.url} alt={img.name} className="h-16 w-16 rounded-lg object-cover" />
              <button type="button" aria-label="Remove image" onClick={() => setImages((l) => l.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-raised p-0.5">
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      <textarea
        ref={area} rows="1" value={text} placeholder="Message Mbunie AI" autoFocus
        className="w-full resize-none bg-transparent px-1 py-1 text-[15px] outline-none placeholder:text-faint"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }}
        onPaste={(e) => { const files = imageFiles(e.clipboardData?.files); if (files.length) { e.preventDefault(); addImages(files); } }}
      />
      <div className="mt-2 flex items-center gap-2">
        <select value={chatModel} onChange={(e) => saveSettings({ chatModel: e.target.value })} aria-label="Model" className="min-w-0 max-w-44 rounded-lg border border-line bg-raised px-2 py-1.5 text-xs">
          {!models.length && <option>Default model</option>}
          {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        {me && (
          <button type="button" aria-pressed={settings.chatWeb !== false} onClick={() => saveSettings({ chatWeb: settings.chatWeb === false })}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${settings.chatWeb !== false ? "border-accent bg-soft text-accent" : "border-line text-muted"}`}>
            <Icon name="globe" className="h-3.5 w-3.5" />Search
          </button>
        )}
        <span className="flex-1" />
        <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(e) => { addImages(imageFiles(e.target.files)); e.target.value = ""; }} />
        <button type="button" className="icon-btn" onClick={() => picker.current.click()} aria-label="Attach images"><Icon name="clip" /></button>
        {busy
          ? <button type="button" onClick={onStop} aria-label="Stop" className="btn h-9 w-9 !rounded-full !p-0"><Icon name="stop" /></button>
          : <button type="submit" disabled={!text.trim() && !images.length} aria-label="Send" className="btn btn-primary h-9 w-9 !rounded-full !p-0"><Icon name="send" /></button>}
      </div>
    </form>
  );
}
