import { useDeferredValue, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context/App";
import Page from "../components/Page";

/** A short piece of the message around the match. */
function excerpt(text, query) {
  const at = Math.max(0, text.toLowerCase().indexOf(query) - 40);
  return `${at ? "…" : ""}${text.slice(at, at + 140)}${text.length > at + 140 ? "…" : ""}`;
}

export default function SearchPage() {
  const { chats } = useApp();
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim().toLowerCase()); // typing stays smooth with many chats

  const results = useMemo(() => !query ? [] : [...chats]
    .sort((a, b) => b.updated - a.updated)
    .flatMap((chat) => {
      const message = chat.messages.find((m) => m.content?.toLowerCase().includes(query));
      if (!message && !chat.title.toLowerCase().includes(query)) return [];
      return [{ chat, preview: message ? excerpt(message.content, query) : "" }];
    }), [chats, query]);

  return (
    <Page>
      <input className="input" type="search" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search your chats" aria-label="Search your chats" />
      {query && <p className="text-faint">{results.length} {results.length === 1 ? "chat" : "chats"} found</p>}
      {results.slice(0, 50).map(({ chat, preview }) => (
        <Link key={chat.id} to={`/chat/${chat.id}`} className="card block !p-4 hover:bg-hover">
          <b className="block truncate font-medium">{chat.title}</b>
          {preview && <span className="mt-1 block break-words text-muted">{preview}</span>}
        </Link>
      ))}
    </Page>
  );
}
