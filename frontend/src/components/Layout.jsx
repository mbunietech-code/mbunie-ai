import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../context/App";
import { call } from "../lib/http";
import { initials, percentLeft } from "../lib/format";
import ErrorBoundary from "./ErrorBoundary";
import Icon from "./Icon";
import useDeleteChat from "../lib/useDeleteChat";

const SECTIONS = [
  { path: "/search", label: "Search", icon: "search", hint: "Ctrl K" },
  { path: "/history", label: "History", icon: "history" },
  { path: "/projects", label: "Projects", icon: "folder" },
  { path: "/plugins", label: "Plugins", icon: "plug" },
];
const RECENT = 30; // older chats are in History
const TITLES = { "/settings": "Settings", ...Object.fromEntries(SECTIONS.map((s) => [s.path, s.label])) };

export default function Layout() {
  const { me, chats, settings, saveSettings } = useApp();
  const [open, setOpen] = useState(false);
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); navigate("/search"); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [navigate]);

  const isLight = settings.theme === "light" || (settings.theme === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  const usage = me?.usage;
  const balance = !me ? "Demo mode · not connected"
    : !usage || usage.unlimited ? "Superadmin · Unlimited"
    : `${usage.plan} · ${Math.min(percentLeft(usage.five_hour), percentLeft(usage.weekly))}% left`;

  const remove = useDeleteChat();

  const logout = async () => {
    try { await call("/auth/logout", {}); } catch { /* the session may already be gone */ }
    location.reload();
  };

  // Back to where the person came from; a page opened directly has nowhere to go back to.
  const close = () => (key === "default" ? navigate("/chat") : navigate(-1));

  const toggleTheme = () =>
    saveSettings({ theme: document.documentElement.dataset.theme === "dark" ? "light" : "dark" });

  return (
    <div className="flex h-dvh overflow-hidden">
      {open && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setOpen(false)} />}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-panel p-3 transition-transform md:static md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <Link to="/chat" className="flex items-center gap-2 px-2 py-1 text-base">
          <img src="/assets/logo-mark.png" alt="" className="h-7 w-7 object-contain" />
          <span>Mbunie <b>AI</b></span>
        </Link>
        <Link to="/chat" className="btn mt-4"><Icon name="plus" />New chat</Link>
        <nav className="mt-3 space-y-0.5">
          {SECTIONS.map((s) => (
            <NavLink key={s.path} to={s.path} className={({ isActive }) => `flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-hover ${isActive ? "bg-hover text-ink" : "text-muted"}`}>
              <Icon name={s.icon} /><span className="flex-1">{s.label}</span>
              {s.hint && <kbd className="text-[11px] text-faint">{s.hint}</kbd>}
            </NavLink>
          ))}
        </nav>

        <p className="mt-5 px-2 text-xs font-medium text-faint">Recent chats</p>
        <nav className="mt-1 flex-1 overflow-y-auto">
          {!chats.length && <p className="px-2 py-2 text-faint">No chats yet</p>}
          {[...chats].sort((a, b) => b.updated - a.updated).slice(0, RECENT).map((chat) => (
            <div key={chat.id} className="group relative">
              <NavLink to={`/chat/${chat.id}`} className={({ isActive }) => `block truncate rounded-lg py-2 pl-2 pr-9 hover:bg-hover ${isActive ? "bg-hover text-ink" : "text-muted"}`}>
                {chat.messages.at(-1)?.streaming ? "● " : ""}{chat.title}
              </NavLink>
              <button onClick={() => remove(chat.id)} aria-label="Delete chat" className="icon-btn absolute right-0.5 top-0.5 md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100">
                <Icon name="trash" />
              </button>
            </div>
          ))}
          {chats.length > RECENT && <Link to="/history" className="block px-2 py-2 text-accent">All {chats.length} chats</Link>}
        </nav>

        <div className="flex items-center gap-2 border-t border-line pt-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-xs font-semibold text-white">{initials(me?.user.name)}</span>
          <div className="min-w-0 flex-1">
            <b className="block truncate font-medium">{me?.user.name || "Mbunie AI"}</b>
            <small className="block truncate text-faint">{balance}</small>
          </div>
          <Link to="/settings" className="icon-btn" aria-label="Settings"><Icon name="gear" /></Link>
        </div>
        {me && <button onClick={logout} className="btn mt-3 w-full text-danger"><Icon name="logout" />Log out</button>}
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
          <button className="icon-btn md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu" className="h-5 w-5" /></button>
          <b className="flex-1 truncate font-medium">
            {TITLES[pathname] || chats.find((c) => pathname === `/chat/${c.id}`)?.title || "New chat"}
          </b>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Switch light or dark"><Icon name={isLight ? "moon" : "sun"} /></button>
          {TITLES[pathname] && <button className="icon-btn" onClick={close} aria-label="Close" title="Close and go back"><Icon name="x" className="h-5 w-5" /></button>}
        </header>
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<p className="animate-pulse p-6 text-muted">Loading…</p>}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
