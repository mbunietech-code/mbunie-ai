import { short } from "../lib/format";
import Icon from "./Icon";

export default function FileChips({ files, onRemove, className = "mb-2" }) {
  if (!files?.length) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {files.map((f, i) => (
        <span key={f.name} className="flex max-w-full items-center gap-1.5 rounded-lg border border-edge bg-raised px-2 py-1 text-xs">
          <Icon name="file" className="h-3.5 w-3.5 shrink-0" /><span className="truncate font-mono">{f.name}</span><span className="text-faint">{short(f.text.length)} chars</span>
          {onRemove && <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onRemove(i)}><Icon name="x" className="h-3.5 w-3.5" /></button>}
        </span>
      ))}
    </div>
  );
}
