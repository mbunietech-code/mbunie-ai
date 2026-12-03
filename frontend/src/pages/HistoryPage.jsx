import { useState } from "react";
import { Link } from "react-router-dom";
import useDeleteChat from "../lib/useDeleteChat";
import { useApp } from "../context/App";
import Icon from "../components/Icon";
import Page from "../components/Page";

const DAY = 86400000;
function groupName(time) {
  const today = new Date().setHours(0, 0, 0, 0);
  if (time >= today) return "Today";
  if (time >= today - DAY) return "Yesterday";
  if (time >= today - 7 * DAY) return "Previous 7 days";
  return "Older";
}

export default function HistoryPage() {
  const { chats } = useApp();
  const remove = useDeleteChat();
  const [count, setCount] = useState(50);
  const groups = {};
  for (const chat of [...chats].sort((a, b) => b.updated - a.updated).slice(0, count)) (groups[groupName(chat.updated)] ||= []).push(chat);

  return (
    <Page>
      {!chats.length && <p className="text-muted">No chats yet. <Link to="/chat" className="text-accent">Start one</Link>.</p>}
      {Object.entries(groups).map(([name, list]) => (
        <section key={name} className="space-y-2">
          <h2 className="text-xs font-medium text-faint">{name}</h2>
          {list.map((chat) => (
            <div key={chat.id} className="card flex items-center gap-2 !p-2">
              <Link to={`/chat/${chat.id}`} className="min-w-0 flex-1 rounded-lg px-2 py-1 hover:bg-hover">
                <b className="block truncate font-medium">{chat.title}</b>
                <small className="text-faint">{chat.messages.length} messages · {new Date(chat.updated).toLocaleString()}</small>
              </Link>
              <button className="icon-btn" aria-label="Delete chat" onClick={() => remove(chat.id)}>
                <Icon name="trash" />
              </button>
            </div>
          ))}
        </section>
      ))}
      {chats.length > count && <button className="btn w-full" onClick={() => setCount((c) => c + 50)}>Show more</button>}
    </Page>
  );
}
