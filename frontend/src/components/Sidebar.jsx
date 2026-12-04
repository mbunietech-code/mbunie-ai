import { Link, NavLink } from "react-router-dom";
import { useApp } from "../context/App";
import { useCode } from "../context/Code";
import { percentLeft } from "../lib/format";
import { KIND_ICON, taskStatus } from "../lib/tasks";
import useDeleteChat from "../lib/useDeleteChat";
import useLogout from "../lib/useLogout";
import Icon from "./Icon";
import { Avatar, Menu, MenuItem, Spinner, UsageBars } from "./ui";

const CHAT_NAV = [["/search", "Search", "search"], ["/history", "History", "history"]];
const CODE_NAV = [["/code", "Tasks", "code"], ["/reviews", "Code review", "review"], ["/automations", "Automations", "clock"],
  ["/environments", "Environments", "layers"], ["/projects", "Projects", "folder"], ["/integrations", "Integrations", "plug"]];
const RECENT = 30;
const row = ({ isActive }) => `flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-hover ${isActive ? "bg-hover text-ink" : "text-muted"}`;

function RecentChats() {
  const { chats } = useApp();
  const remove = useDeleteChat();
  if (!chats.length) return <p className="px-2 py-2 text-faint">No chats yet</p>;
  return (
    <>
      {[...chats].sort((a, b) => b.updated - a.updated).slice(0, RECENT).map((chat) => (
        <div key={chat.id} className="group relative">
          <NavLink to={`/chat/${chat.id}`} className={(s) => `${row(s)} pr-9`}>
            {chat.messages.at(-1)?.streaming && <Spinner />}<span className="truncate">{chat.title}</span>
          </NavLink>
          <button onClick={() => remove(chat.id)} aria-label="Delete chat" className="icon-btn absolute right-0.5 top-0.5 md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100"><Icon name="trash" /></button>
        </div>
      ))}
      {chats.length > RECENT && <Link to="/history" className="block px-2 py-2 text-accent">All {chats.length} chats</Link>}
    </>
  );
}

function RecentTasks() {
  const code = useCode();
  const list = code.data.tasks.filter((t) => !t.archived).sort((a, b) => b.updated - a.updated).slice(0, 40);
  if (!list.length) return <p className="px-2 py-2 text-faint">No tasks yet</p>;
  return list.map((t) => (
    <NavLink key={t.id} to={`/task/${t.id}`} className={row}>
      {["running", "waiting"].includes(taskStatus(t)) ? <Spinner /> : <Icon name={KIND_ICON[t.kind]} className="h-4 w-4 shrink-0" />}
      <span className="truncate">{t.title}</span>
    </NavLink>
  ));
}

function UserMenu() {
  const { me, isAdmin } = useApp();
  const logout = useLogout();
  const usage = me?.usage;
  const left = !usage || usage.unlimited ? 100 : Math.min(percentLeft(usage.five_hour), percentLeft(usage.weekly));
  const balance = !me ? "Demo mode · not connected" : !usage || usage.unlimited ? "Superadmin · Unlimited" : `${usage.plan} · ${left}% left`;
  const items = [...(me ? [["/profile", "Profile", "user"], ["/upgrade", "Upgrade plan", "rocket"]] : []),
    ["/personalization", "Personalization", "brain"], ["/settings", "Settings", "gear"],
    ...(isAdmin ? [["/admin", "Admin", "shield"], ["/knowledge", "Knowledge", "book"]] : []), ["/help", "Help", "help"]];
  return (
    <Menu wrapper="relative" className="bottom-full left-0 mb-2 max-h-[80vh] w-full overflow-y-auto"
      button={({ open, toggle }) => (
        <button onClick={toggle} aria-haspopup="menu" aria-expanded={open} className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left hover:bg-hover">
          <Avatar name={me?.user.name} />
          <span className="min-w-0 flex-1"><b className="block truncate font-medium">{me?.user.name || "Mbunie AI"}</b><small className={`block truncate ${left <= 15 ? "text-danger" : "text-faint"}`}>{balance}</small></span>
          <Icon name="down" className="h-4 w-4 rotate-180" />
        </button>
      )}>
      {(close) => (
        <>
          {me && (
            <div className="space-y-3 border-b border-line p-2.5">
              <div><b className="block truncate">{me.user.name}</b><small className="block truncate text-faint">{me.user.email}</small></div>
              <div className="text-xs"><UsageBars usage={usage} /></div>
            </div>
          )}
          {items.map(([to, label, icon]) => <Link key={to} to={to} onClick={close} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-hover"><Icon name={icon} />{label}</Link>)}
          {me && <MenuItem icon="logout" className="border-t border-line text-danger" onClick={logout}>Log out</MenuItem>}
        </>
      )}
    </Menu>
  );
}

/** The account menu, with logging out always in sight below it. */
function Account() {
  const { me } = useApp();
  const logout = useLogout();
  return (
    <div className="space-y-2 border-t border-line pt-3">
      <UserMenu />
      {me ? <button onClick={logout} className="btn w-full text-danger"><Icon name="logout" />Log out</button> : (
        <div role="status" className="space-y-2 rounded-lg border border-edge p-3 text-xs">
          <p className="text-muted">The Mbunie AI server is not running, so you are not signed in. Start it, then connect.</p>
          <button onClick={() => location.reload()} className="btn w-full"><Icon name="retry" />Connect</button>
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ chatMode, open, collapsed, onSearch }) {
  const { canCode } = useApp();
  const mode = (to, label, icon, on) => <Link to={to} className={`flex flex-1 items-center justify-center gap-2 rounded-md py-1.5 ${on ? "bg-hover text-ink" : "text-muted"}`}><Icon name={icon} />{label}</Link>;
  return (
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-line bg-panel p-3 transition-transform md:static md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "md:hidden" : ""}`}>
      <Link to="/chat" className="flex items-center gap-2 px-2 py-1 text-base"><img src="/assets/logo-mark.png" alt="" className="h-7 w-7 object-contain" /><span>Mbunie <b>AI</b></span></Link>
      {canCode && <div className="mt-4 flex gap-1 rounded-lg border border-line p-1">{mode("/chat", "Chat", "chat", chatMode)}{mode("/code", "Code", "code", !chatMode)}</div>}
      <Link to={chatMode ? "/chat" : "/code"} className="btn mt-3"><Icon name="plus" />{chatMode ? "New chat" : "New task"}</Link>
      <nav className="mt-3 space-y-0.5">
        <button onClick={onSearch} className={`${row({})} w-full text-left`}><Icon name="search" /><span className="flex-1">Command palette</span><kbd className="text-[11px] text-faint">Ctrl K</kbd></button>
        {(chatMode ? CHAT_NAV : CODE_NAV).map(([to, label, icon]) => <NavLink key={to} to={to} className={row}><Icon name={icon} />{label}</NavLink>)}
      </nav>
      <p className="mt-4 px-2 text-xs font-medium text-faint">{chatMode ? "Chats" : "Recent tasks"}</p>
      <nav className="mt-1 min-h-0 flex-1 overflow-y-auto">{chatMode ? <RecentChats /> : <RecentTasks />}</nav>
      <Account />
    </aside>
  );
}
