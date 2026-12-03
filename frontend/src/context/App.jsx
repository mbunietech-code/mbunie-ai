import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import API from "../lib/api";
import { read, storageKeys, write } from "../lib/storage";
import { useToast } from "./Toast";

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
// The actions never change, so components that only need them do not re-render while a reply streams.
const ActionsContext = createContext(null);
export const useChatActions = () => useContext(ActionsContext);

const DEFAULTS = { theme: "system", instructions: "", memory: [], chatWeb: true };
const uid = () => Math.random().toString(36).slice(2, 10);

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
        setSettings((s) => (list.some((m) => m.id === s.chatModel) ? s : { ...s, chatModel: chatDefault || fallback }));
      })
      .catch((e) => toast(`Could not load models: ${e.message}`));
  }, [initialMe, toast]);

  const chatModel = models.some((m) => m.id === settings.chatModel) ? settings.chatModel : models[0]?.id;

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
      patchReply(chatId, replyId, ({ streaming, status, ...m }) => (error ? { ...m, error } : m));
    };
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
        token: (e) => { pending += e.text; timer ||= setTimeout(flush, 50); },
        usage: (e) => setMe((current) => current && { ...current, usage: e.usage }),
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
      <AppContext.Provider value={{ me, keys, settings, saveSettings, models, chatModel, chats, chatActions }}>
        {children}
      </AppContext.Provider>
    </ActionsContext.Provider>
  );
}
