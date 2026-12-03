import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { call } from "./lib/http";
import { AppProvider } from "./context/App";
import Layout from "./components/Layout";
import ChatPage from "./pages/ChatPage";

// Each page is downloaded the first time it is opened.
const AuthPage = lazy(() => import("./pages/AuthPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const HistoryPage = lazy(() => import("./pages/HistoryPage"));
const ProjectsPage = lazy(() => import("./pages/ProjectsPage"));
const PluginsPage = lazy(() => import("./pages/PluginsPage"));

export default function App() {
  // status: loading | auth (sign-in needed) | ready (signed in, or demo mode when me is null)
  const [session, setSession] = useState({ status: "loading", me: null, config: {} });

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/auth/me");
        if (r.ok) return setSession({ status: "ready", me: await r.json(), config: {} });
        if (r.status === 401) {
          const config = await call("/auth/config").catch(() => ({}));
          return setSession({ status: "auth", me: null, config });
        }
      } catch { /* no server: demo mode */ }
      setSession({ status: "ready", me: null, config: {} });
    })();
  }, []);

  if (session.status === "loading") return <div className="grid h-dvh place-items-center text-muted">Loading…</div>;
  if (session.status === "auth") return <Suspense fallback={null}><AuthPage config={session.config} /></Suspense>;

  return (
    <AppProvider initialMe={session.me}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/chat/:id?" element={<ChatPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/plugins" element={<PluginsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/chat" replace />} />
        </Route>
      </Routes>
    </AppProvider>
  );
}
