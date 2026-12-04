import { useEffect, useRef } from "react";
import { useApp } from "../context/App";
import useImages from "../lib/useImages";
import { AttachButton, Thumbnails } from "./Attachments";
import ModelPicker from "./ModelPicker";
import { useToast } from "../context/Toast";
import Icon from "./Icon";

export default function Composer({ text, setText, busy, onSend, onStop }) {
  const { me, models, chatModel, settings, saveSettings } = useApp();
  const toast = useToast();
  const { images, add, onPaste, remove, clear } = useImages();
  const area = useRef(null);
  const web = settings.chatWeb !== false;

  useEffect(() => {
    const el = area.current;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);

  const submit = (e) => {
    e?.preventDefault();
    if (busy || (!text.trim() && !images.length)) return;
    onSend(text.trim(), images);
    clear();
  };
  const toggleWeb = () => {
    saveSettings({ chatWeb: !web });
    toast(web ? "Search is off: answers use the model and your knowledge only" : "Search is on: answers use the web and cite sources");
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-edge bg-panel p-3 focus-within:border-accent">
      <Thumbnails images={images} onRemove={remove} />
      <textarea
        ref={area} data-prompt rows="1" value={text} placeholder="Message Mbunie AI" autoFocus
        className="w-full resize-none bg-transparent px-1 py-1 text-[15px] outline-none placeholder:text-faint"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }}
        onPaste={onPaste}
      />
      <div className="mt-2 flex items-center gap-2">
        <ModelPicker models={models} value={chatModel} onChange={(id) => saveSettings({ chatModel: id })} />
        {me && (
          <button type="button" aria-pressed={web} onClick={toggleWeb}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${web ? "border-accent bg-soft text-accent" : "border-line text-muted"}`}>
            <Icon name="globe" className="h-3.5 w-3.5" />Search
          </button>
        )}
        <span className="flex-1" />
        <AttachButton onFiles={add} />
        {busy
          ? <button type="button" onClick={onStop} aria-label="Stop" className="btn h-9 w-9 !rounded-full !p-0"><Icon name="stop" /></button>
          : <button type="submit" disabled={!text.trim() && !images.length} aria-label="Send" className="btn btn-primary h-9 w-9 !rounded-full !p-0"><Icon name="send" /></button>}
      </div>
    </form>
  );
}
