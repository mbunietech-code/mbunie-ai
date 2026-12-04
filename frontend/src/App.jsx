import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { call } from "./lib/http";
import { read } from "./lib/storage";
import { AppProvider, useApp } from "./context/App";
import { CodeProvider } from "./context/Code";
import Layout from "./components/Layout";
import ChatPage from "./pages/ChatPage";

// Each page is downloaded the first time it is opened.
const page = (load) => lazy(load);
const AuthPage = page(() => import("./pages/AuthPage"));
const CODE_ROUTES = {
  "/code": page(() => import("./pages/CodePage")),
  "/task/:id": page(() => import("./pages/TaskPage")),
  "/reviews": page(() => import("./pages/ReviewsPage")),
  "/automations": page(() => import("./pages/AutomationsPage")),
  "/environments": page(() => import("./pages/EnvironmentsPage")),
  "/projects": page(() => import("./pages/ProjectsPage")),
  "/integrations": page(() => import("./pages/IntegrationsPage")),
};
const ROUTES = {
  "/search": page(() => import("./pages/SearchPage")),
  "/history": page(() => import("./pages/HistoryPage")),
  "/settings": page(() => import("./pages/SettingsPage")),
  "/profile": page(() => import("./pages/ProfilePage")),
  "/upgrade": page(() => import("./pages/UpgradePage")),
  "/personalization": page(() => import("./pages/PersonalizationPage")),
  "/help": page(() => import("./pages/HelpPage")),
  "/admin": page(() => import("./pages/AdminPage")),
  "/knowledge": page(() => import("./pages/KnowledgePage")),
};

/** Accounts without Code access are sent to the chat. */
function CodeOnly() {
  const { canCode } = useApp();
  return canCode ? <Outlet /> : <Navigate to="/chat" replace />;
}

const routes = (map) => Object.entries(map).map(([path, Page]) => <Route key={path} path={path} element={<Page />} />);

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

  // Before sign-in there is no account yet: follow the shared theme setting, or the device.
  useEffect(() => {
    const theme = read("bajuun.settings.v1", {}).theme;
    const dark = theme === "dark" || (theme !== "light" && !matchMedia("(prefers-color-scheme: light)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, []);

  if (session.status === "loading") return <div className="grid h-dvh place-items-center text-muted">Loading…</div>;
  if (session.status === "auth") return <Suspense fallback={null}><AuthPage config={session.config} /></Suspense>;

  return (
    <AppProvider initialMe={session.me}>
      <CodeProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/chat/:id?" element={<ChatPage />} />
            <Route element={<CodeOnly />}>{routes(CODE_ROUTES)}</Route>
            {routes(ROUTES)}
            <Route path="*" element={<Navigate to="/chat" replace />} />
          </Route>
        </Routes>
      </CodeProvider>
    </AppProvider>
  );
}
