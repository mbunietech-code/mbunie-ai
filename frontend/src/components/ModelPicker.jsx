import { Menu, MenuItem } from "./ui";
import Icon from "./Icon";

const TONES = { nova: "bg-brand", baju: "bg-emerald-600", gao: "bg-violet-600" };

function look(model) {
  const id = model.id || "";
  const provider = model.provider || "Mbunie AI";
  if (provider === "Mbunie AI" || !id.includes(":")) return { group: "Mbunie AI", tone: TONES[(id.split(":")[1] || id).split(":")[0]] || "bg-brand" };
  if (id.startsWith("anthropic:")) return { group: "Claude · Anthropic", tone: "bg-amber-600", mark: "C" };
  if (id.startsWith("openai:")) return { group: "ChatGPT · OpenAI", tone: "bg-teal-600", mark: "G" };
  return { group: provider, tone: "bg-zinc-600", mark: (model.name || "?")[0] };
}

export function ModelAvatar({ model, className = "h-5 w-5 text-[10px]" }) {
  const { tone, mark } = look(model);
  return (
    <span className={`grid shrink-0 place-items-center rounded-md font-semibold text-white ${mark ? tone : "bg-raised"} ${className}`}>
      {mark || <img src="/assets/logo-mark.png" alt="" className="h-4/5 w-4/5 object-contain" />}
    </span>
  );
}

export default function ModelPicker({ models, value, onChange, up = true }) {
  const current = models.find((m) => m.id === value) || { id: value || "", name: "Default model" };
  const groups = {};
  for (const m of models) (groups[look(m).group] ||= []).push(m);
  return (
    <Menu className={`left-0 max-h-80 w-72 overflow-y-auto ${up ? "bottom-full mb-1" : "top-full mt-1"}`}
      button={({ open, toggle }) => (
        <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} title={`Model: ${current.name}`}
          className="pill max-w-52"><ModelAvatar model={current} /><span className="truncate">{current.name}</span><Icon name="down" className="h-3 w-3" /></button>
      )}>
      {(close) => Object.entries(groups).map(([group, list]) => (
        <div key={group}>
          <p className="px-2.5 py-1 text-xs text-faint">{group}</p>
          {list.map((m) => (
            <MenuItem key={m.id} onClick={() => { onChange(m.id); close(); }}>
              <ModelAvatar model={m} className="h-7 w-7 text-xs" />
              <span className="min-w-0 flex-1"><b className="block truncate font-medium">{m.name}</b>{m.detail && <small className="block truncate text-faint">{m.detail}</small>}</span>
              {m.id === value && <Icon name="check" className="h-4 w-4 text-accent" />}
            </MenuItem>
          ))}
        </div>
      ))}
    </Menu>
  );
}
