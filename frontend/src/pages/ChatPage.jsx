import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useApp, useChatActions } from "../context/App";
import Composer from "../components/Composer";
import Message from "../components/Message";
import { overlayOpen } from "../components/ui";

const SUGGESTIONS = [
  ["Explain a concept", "Explain how the internet works in simple terms"],
  ["Write something", "Write a short professional email asking for a meeting next week"],
  ["Brainstorm", "Give me 10 business ideas I can start in Tanzania with little capital"],
  ["Learn a skill", "Create a 4-week plan to learn Python from zero"],
];

export default function ChatPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { chats, models } = useApp();
  const chatActions = useChatActions();
  const [away, setAway] = useState(false); // scrolled up from the newest message
  const chat = chats.find((c) => c.id === id);
  const [text, setText] = useState("");
  const scroller = useRef(null);
  const follow = useRef(true); // stay at the bottom unless the reader scrolled up
  const busy = !!chat?.messages.at(-1)?.streaming;

  useEffect(() => { follow.current = true; setAway(false); }, [id]);
  useEffect(() => {
    if (follow.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [chat]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && busy && !overlayOpen()) chatActions.stop(id); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (id && !chat) return <Navigate to="/chat" replace />;

  const send = (content, images) => {
    const chatId = chatActions.send(id, content, images);
    if (!chatId) return;
    setText("");
    follow.current = true;
    if (chatId !== id) navigate(`/chat/${chatId}`);
  };

  return (
    <div className={`flex min-h-0 flex-1 flex-col ${chat ? "" : "justify-center overflow-y-auto"}`}>
      {chat ? (
        <div ref={scroller} className="flex-1 overflow-y-auto"
          onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160; setAway(!follow.current); }}>
          <div className="mx-auto max-w-3xl space-y-6 px-4 py-6">
            {chat.messages.map((m, i) => (
              <Message key={m.id || i} chatId={chat.id} message={m} index={i} isLast={i === chat.messages.length - 1}
                model={m.model && (models.find((x) => x.id === m.model) || { id: m.model, name: m.model.replace(/^\w+:/, "") })} />
            ))}
          </div>
        </div>
      ) : (
        <div className="px-4 pb-6 text-center">
          <img src="/assets/logo-mark.png" alt="" className="mx-auto h-14 w-14 object-contain" />
          <h1 className="mt-4 text-2xl font-semibold">How can I help you today?</h1>
        </div>
      )}

      <div className="relative mx-auto w-full max-w-3xl px-4 pb-4">
        {chat && away && (
          <button className="btn rise absolute -top-12 left-1/2 -translate-x-1/2 !rounded-full bg-raised shadow-lg"
            onClick={() => scroller.current.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" })}>
            ↓ Latest
          </button>
        )}
        <Composer text={text} setText={setText} busy={busy} onSend={send} onStop={() => chatActions.stop(id)} />
        {chat ? (
          <p className="mt-2 text-center text-xs text-faint">Mbunie AI can make mistakes. Check important information.</p>
        ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {SUGGESTIONS.map(([title, prompt]) => (
              <button key={title} onClick={() => send(prompt, [])} className="rounded-xl border border-line p-3 text-left hover:bg-hover">
                <b className="block font-medium">{title}</b>
                <span className="text-muted">{prompt}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
