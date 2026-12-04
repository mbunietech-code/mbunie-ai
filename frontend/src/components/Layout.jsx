import { Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../context/App";
import useLogout from "../lib/useLogout";
import CommandPalette from "./CommandPalette";
import ErrorBoundary from "./ErrorBoundary";
import Icon from "./Icon";
import PageTitle, { TITLES } from "./PageTitle";
import Shortcuts from "./Shortcuts";
import Sidebar from "./Sidebar";
import { overlayOpen } from "./ui";

export default function Layout() {
  const { me, settings, saveSettings, canCode } = useApp();
  const logout = useLogout();
  const [open, setOpen] = useState(false); // the sidebar on small screens
  const [dialog, setDialog] = useState(null); // "palette" | "shortcuts"
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  // Pages shared by both sections keep the sidebar of the section the reader came from.
  const section = useRef(true);
  if (/^\/(chat|search|history)/.test(pathname)) section.current = true;
  else if (/^\/(code|task|reviews|automations|environments|projects|integrations)/.test(pathname)) section.current = false;
  const chatMode = !canCode || section.current;

  useEffect(() => setOpen(false), [pathname]);

  const toggleSidebar = () => (matchMedia("(min-width: 768px)").matches ? saveSettings({ sidebar: settings.sidebar === false }) : setOpen((v) => !v));
  const toggleTheme = () => saveSettings({ theme: document.documentElement.dataset.theme === "dark" ? "light" : "dark" });

  useEffect(() => {
    const shortcuts = () => setDialog("shortcuts");
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); setDialog((d) => (d === "palette" ? null : "palette")); return; }
      if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); toggleSidebar(); return; }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
      if (typing || mod || e.altKey || overlayOpen()) return;
      if (e.key === "n" || e.key === "N") { e.preventDefault(); navigate(chatMode ? "/chat" : "/code"); }
      else if (e.key === "?") { e.preventDefault(); shortcuts(); }
      else if (e.key === "/") { const box = document.querySelector("[data-prompt]"); if (box) { e.preventDefault(); box.focus(); } }
    };
    addEventListener("keydown", onKey);
    addEventListener("mbunie:shortcuts", shortcuts);
    return () => { removeEventListener("keydown", onKey); removeEventListener("mbunie:shortcuts", shortcuts); };
  });

  const isLight = settings.theme === "light" || (settings.theme === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  const closable = TITLES[pathname] && pathname !== "/code";
  // Back to where the person came from; a page opened directly has nowhere to go back to.
  const close = () => (key === "default" ? navigate(chatMode ? "/chat" : "/code") : navigate(-1));

  return (
    <div className="flex h-dvh overflow-hidden">
      {open && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setOpen(false)} />}
      <Sidebar chatMode={chatMode} open={open} collapsed={settings.sidebar === false} onSearch={() => { setOpen(false); setDialog("palette"); }} />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
          <button className="icon-btn md:hidden" onClick={toggleSidebar} aria-label="Open menu"><Icon name="menu" className="h-5 w-5" /></button>
          <button className="icon-btn !hidden md:!inline-flex" onClick={toggleSidebar} aria-label="Toggle sidebar" title="Toggle sidebar (Ctrl+B)"><Icon name="sidebar" /></button>
          <PageTitle />
          <button className="icon-btn" onClick={toggleTheme} aria-label="Switch light or dark"><Icon name={isLight ? "moon" : "sun"} /></button>
          {me && settings.sidebar === false && <button className="icon-btn !hidden md:!inline-flex" onClick={logout} aria-label="Log out" title="Log out"><Icon name="logout" /></button>}
          {closable && <button className="icon-btn" onClick={close} aria-label="Close" title="Close and go back"><Icon name="x" className="h-5 w-5" /></button>}
        </header>
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<p className="animate-pulse p-6 text-muted">Loading…</p>}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      {dialog === "palette" && <CommandPalette onClose={() => setDialog(null)} onToggleSidebar={toggleSidebar} onToggleTheme={toggleTheme} />}
      {dialog === "shortcuts" && <Shortcuts onClose={() => setDialog(null)} />}
    </div>
  );
}
