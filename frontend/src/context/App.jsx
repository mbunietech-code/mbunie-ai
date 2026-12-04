import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import API from "../lib/api";
import { percentLeft, resetText, uid } from "../lib/format";
import { read, recordUsage, storageKeys, write } from "../lib/storage";
import { useToast } from "./Toast";

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
// The actions never change, so components that only need them do not re-render while a reply streams.
const ActionsContext = createContext(null);
export const useChatActions = () => useContext(ActionsContext);

const DEFAULTS = {
  theme: "system", instructions: "", memory: [], chatWeb: true, notify: false, sidebar: true, inspector: true, split: 50,
  effort: "medium", attempts: 1, permissions: "ask", location: "worktree", web: false, envId: "env-1", branch: "main",
};
// Who the assistant is; the server's config.json ("assistant") is the source of truth.
const ABOUT = {
  name: "Mbunie AI", owner: "Mbunietech", developer: "Amiri Bajuun", default: "Nova",
  models: [{ id: "nova", name: "Nova", role: "Chat and coding" }, { id: "baju", name: "Baju", role: "Coding" }, { id: "gao", name: "Gao", role: "Research" }],
};

function loadChats(key) {
  // A reload kills any reply that was still streaming.
  return read(key, []).map((c) => ({
    ...c,
    messages: c.messages.map(({ streaming, ...m }) => (streaming ? { ...m, error: m.error || "Interrupted (page reloaded)" } : m)),
  }));
}

export function AppProvider({ initialMe, children }) {
  const toast = useToast();
  const [me, setMe] = useState(initialMe);
  const [keys] = useState(() => storageKeys(initialMe));
  // The stored object may hold settings of the original app; they are kept as they are.
  const [settings, setSettings] = useState(() => ({ ...DEFAULTS, ...read(keys.settings, {}) }));
  // Demo model names mean nothing to a real server: signed in, the list stays empty until it answers.
  const [models, setModels] = useState(() => (initialMe ? [] : [...API.MODELS]));
  const [chats, setChats] = useState(() => loadChats(keys.chats));
  const [about, setAbout] = useState(ABOUT);
  const chatsRef = useRef(chats);
  const runs = useRef(new Map()); // chat id -> cancel()

  const changeChats = useCallback((fn) => {
    chatsRef.current = fn(chatsRef.current);
    setChats(chatsRef.current);
  }, []);

  // Save at once when the tab is closed, so the last words of a reply are not lost.
  useEffect(() => {
    const flush = () => write(keys.chats, chatsRef.current);
    addEventListener("pagehide", flush);
    return () => removeEventListener("pagehide", flush);
  }, [keys]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (!write(keys.chats, chats)) toast("Browser storage is full. Delete old chats.");
    }, 250);
    return () => clearTimeout(t);
  }, [chats, keys, toast]);

  const saveSettings = useCallback((patch) => setSettings((s) => ({ ...s, ...patch })), []);
  useEffect(() => { write(keys.settings, settings); }, [settings, keys]);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && !media.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);

  API.configure(me ? { mode: "http", endpoint: "/api" } : { mode: "demo" });

  useEffect(() => {
    if (!initialMe) return;
    API.loadModels()
      .then(({ models: list, chat_default: chatDefault, default: fallback }) => {
        if (!list.length) return toast("The server has no models. Start Ollama (ollama serve) and reload.");
        setModels(list);
        const has = (id) => list.some((m) => m.id === id);
        setSettings((s) => ({ ...s, model: has(s.model) ? s.model : fallback || list[0].id, chatModel: has(s.chatModel) ? s.chatModel : chatDefault || fallback }));
      })
      .catch((e) => toast(`Could not load models: ${e.message}`));
    API.loadAbout().then((info) => setAbout((a) => ({ ...a, ...info }))).catch(() => {});
  }, [initialMe, toast]);

  const pick = (id) => (models.some((m) => m.id === id) ? id : models[0]?.id);
  const chatModel = pick(settings.chatModel);
  const codeModel = pick(settings.model);

  const setUsage = useCallback((usage) => {
    if (!usage) return;
    setMe((current) => current && { ...current, usage });
    if (usage.unlimited) return;
    const empty = [usage.weekly, usage.five_hour].find((b) => b && percentLeft(b) === 0);
    if (empty) toast(`Limit reached. ${resetText(empty.resets_at, "", usage.timezone)}`, { label: "Upgrade", run: () => { location.hash = "#/upgrade"; } });
  }, [toast]);

  const patchChat = (id, fn) => changeChats((list) => list.map((c) => (c.id === id ? fn(c) : c)));
  const patchReply = (chatId, replyId, fn) =>
    patchChat(chatId, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === replyId ? fn(m) : m)) }));

  /** Replaces the chat's messages with `messages` and streams a reply to them. */
  function reply(chatId, messages) {
    const replyId = uid();
    const placeholder = { id: replyId, role: "assistant", content: "", model: chatModel, streaming: true };
    patchChat(chatId, (c) => ({ ...c, updated: Date.now(), messages: [...messages, placeholder] }));

    // Tokens can arrive hundreds of times a second: draw them in small batches.
    let pending = "";
    let timer = null;
    const flush = () => {
      clearTimeout(timer);
      timer = null;
      if (!pending) return;
      const text = pending;
      pending = "";
      patchReply(chatId, replyId, (m) => ({ ...m, content: m.content + text, status: "" }));
    };
    const finish = (error) => {
      flush();
      if (!runs.current.has(chatId)) return;
      runs.current.delete(chatId);
      recordUsage(keys.usage, { at: Date.now(), kind: "chat", ms: Date.now() - started, tokens: Math.round(length / 4) });
      patchReply(chatId, replyId, ({ streaming, status, ...m }) => (error ? { ...m, error } : m));
    };
    const started = Date.now();
    let length = 0;
    runs.current.set(chatId, () => {});
    const cancel = API.chat(
      {
        model: chatModel,
        messages: messages.map(({ role, content, images }) => ({ role, content, images: (images || []).map((i) => i.url) })),
        instructions: settings.instructions,
        memory: settings.memory,
        web: settings.chatWeb !== false,
      },
      {
        status: (e) => patchReply(chatId, replyId, (m) => ({ ...m, status: e.text })),
        sources: (e) => patchReply(chatId, replyId, (m) => ({ ...m, sources: e.items, status: "" })),
        token: (e) => { pending += e.text; length += e.text.length; timer ||= setTimeout(flush, 50); },
        usage: (e) => setUsage(e.usage),
        done: () => finish(),
        error: (e) => finish(e.text),
      },
    );
    if (runs.current.has(chatId)) runs.current.set(chatId, () => { cancel(); flush(); });
  }

  const findChat = (id) => chatsRef.current.find((c) => c.id === id);

  const actions = {
    /** Returns the chat id, or null if a reply is still running. */
    send(chatId, content, images) {
      if (chatId && runs.current.has(chatId)) { toast("Wait for the reply to finish, or press Stop"); return null; }
      let chat = chatId && findChat(chatId);
      if (!chat) {
        chat = { id: uid(), title: (content || "Image").split("\n")[0].slice(0, 60), created: Date.now(), messages: [] };
        changeChats((list) => [chat, ...list]);
      }
      reply(chat.id, [...chat.messages, { id: uid(), role: "user", content, images }]);
      return chat.id;
    },
    stop(chatId) {
      const cancel = runs.current.get(chatId);
      if (!cancel) return;
      cancel();
      runs.current.delete(chatId);
      patchChat(chatId, (c) => ({
        ...c,
        messages: c.messages.map(({ streaming, status, ...m }) => (streaming && !m.content ? { ...m, error: "Stopped" } : m)),
      }));
    },
    regenerate(chatId) {
      const chat = findChat(chatId);
      if (!chat || runs.current.has(chatId)) return;
      reply(chatId, chat.messages.at(-1)?.role === "assistant" ? chat.messages.slice(0, -1) : chat.messages);
    },
    edit(chatId, index, content) {
      const chat = findChat(chatId);
      if (!chat || runs.current.has(chatId)) return;
      reply(chatId, [...chat.messages.slice(0, index), { ...chat.messages[index], content }]);
    },
    rename(chatId, title) {
      patchChat(chatId, (c) => ({ ...c, title: title.slice(0, 120) }));
    },
    /** Returns a function that brings the chat back. */
    remove(chatId) {
      actions.stop(chatId);
      const chat = findChat(chatId);
      changeChats((list) => list.filter((c) => c.id !== chatId));
      return () => chat && changeChats((list) => [chat, ...list.filter((c) => c.id !== chatId)]);
    },
  };

  const latest = useRef(actions);
  latest.current = actions;
  const chatActions = useMemo(
    () => Object.fromEntries(Object.keys(latest.current).map((name) => [name, (...args) => latest.current[name](...args)])),
    [],
  );

  return (
    <ActionsContext.Provider value={chatActions}>
      <AppContext.Provider value={{
        me, setMe, setUsage, keys, settings, saveSettings, models, about, chatModel, codeModel, chats, chatActions,
        canCode: !me || !!me.can_code, isAdmin: me?.user.role === "superadmin",
      }}>
        {children}
      </AppContext.Provider>
    </ActionsContext.Provider>
  );
}
