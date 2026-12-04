import { useEffect, useState } from "react";
import { useLocation, useMatch } from "react-router-dom";
import { useApp, useChatActions } from "../context/App";
import { useCode } from "../context/Code";

export const TITLES = {
  "/code": "Tasks", "/reviews": "Code review", "/automations": "Automations", "/environments": "Environments", "/projects": "Projects",
  "/integrations": "Integrations", "/search": "Search", "/history": "History", "/settings": "Settings", "/profile": "Profile",
  "/upgrade": "Upgrade plan", "/personalization": "Personalization", "/help": "Help", "/admin": "Admin", "/knowledge": "Knowledge",
};

/** The heading of the page. A chat's or task's title is renamed by clicking it. */
export default function PageTitle() {
  const { pathname } = useLocation();
  const { chats } = useApp();
  const chatActions = useChatActions();
  const code = useCode();
  const chatId = useMatch("/chat/:id")?.params.id;
  const taskId = useMatch("/task/:id")?.params.id;
  const chat = chats.find((c) => c.id === chatId);
  const task = code.byId(taskId);
  const item = chat || task;
  const [draft, setDraft] = useState(null);

  useEffect(() => setDraft(null), [pathname]);
  useEffect(() => {
    const rename = () => item && setDraft(item.title);
    addEventListener("mbunie:rename", rename);
    return () => removeEventListener("mbunie:rename", rename);
  });

  if (!item) return <b className="min-w-0 flex-1 truncate font-medium">{TITLES[pathname] || "New chat"}</b>;

  const done = (save) => {
    const title = draft?.trim();
    if (save && title) { if (chat) chatActions.rename(chat.id, title); else code.rename(task, title); }
    setDraft(null);
  };
  if (draft === null) {
    return <div className="min-w-0 flex-1"><button className="block max-w-full truncate rounded px-1 font-medium hover:bg-hover" title="Click to rename" onClick={() => setDraft(item.title)}>{item.title}</button></div>;
  }
  return (
    <input className="input !py-1" autoFocus aria-label="Title" value={draft} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={() => done(true)}
      onKeyDown={(e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") { e.stopPropagation(); done(false); } }} />
  );
}
