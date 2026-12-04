import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import API from "../lib/api";
import { createCodeStore } from "../lib/codeStore";
import { useApp } from "./App";
import { useToast } from "./Toast";

const CodeContext = createContext(null);

/** The store, re-rendering the caller whenever it changes. */
export function useCode() {
  const store = useContext(CodeContext);
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}

/** Lives above the routes, so agent runs and automations continue while other pages are open. */
export function CodeProvider({ children }) {
  const { me, keys, settings, codeModel, canCode, setUsage } = useApp();
  const toast = useToast();
  const ctx = useRef(null);
  ctx.current = { settings, model: codeModel, setUsage, toast };
  const [store] = useState(() => createCodeStore(keys, ctx));

  useEffect(() => {
    const timer = canCode ? setInterval(store.tick, 30000) : null;
    addEventListener("pagehide", store.flush);
    return () => { clearInterval(timer); removeEventListener("pagehide", store.flush); };
  }, [store, canCode]);

  // Projects that already exist on the server show up as environments.
  useEffect(() => {
    if (!me?.can_code) return;
    API.loadProjects().then((list) => list.forEach(store.addProject)).catch(() => {});
  }, [store, me?.can_code]);

  return <CodeContext.Provider value={store}>{children}</CodeContext.Provider>;
}
