import { useState } from "react";
import { useCode } from "../context/Code";
import Icon from "../components/Icon";
import Page from "../components/Page";
import TaskComposer from "../components/TaskComposer";
import TaskList from "../components/TaskList";

const SUGGESTIONS = [
  ["code", "Build a feature", "Add a login page with form validation and tests", "Build a login page with form validation and tests"],
  ["warn", "Fix a bug", "Find why the tests fail and fix the root cause", "Find the bug causing the failing tests and fix the root cause"],
  ["chat", "Understand code", "Get a tour of how this codebase is organized", "Explain how this codebase is structured and where the main logic lives"],
  ["shield", "Security check", "Scan for vulnerabilities and unsafe patterns", "Review this project for security vulnerabilities and suggest fixes"],
];
const TABS = {
  tasks: ["Tasks", (t) => !t.archived && t.kind !== "review"],
  reviews: ["Code reviews", (t) => !t.archived && t.kind === "review"],
  archived: ["Archive", (t) => t.archived],
};

export default function CodePage() {
  const code = useCode();
  const [text, setText] = useState("");
  const [tab, setTab] = useState("tasks");
  const list = code.data.tasks.filter(TABS[tab][1]);
  return (
    <Page wide="max-w-3xl">
      <div className="space-y-2 pt-6 text-center">
        <h1 className="text-3xl font-semibold">What are we <span className="bg-brand bg-clip-text text-transparent">building</span> next?</h1>
        <p className="text-muted">Hand off a task. Mbunie AI plans it, writes the code, runs the tests and prepares a pull request.</p>
      </div>
      <TaskComposer text={text} setText={setText} placeholder="Describe a task, ask a question, or paste an error" />
      <div className="grid gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map(([icon, title, description, prompt]) => (
          <button key={title} onClick={() => setText(prompt)} className="flex gap-3 rounded-xl border border-line p-3 text-left hover:bg-hover">
            <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <span><b className="block font-medium">{title}</b><small className="text-muted">{description}</small></span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1 border-b border-line pt-4">
        {Object.entries(TABS).map(([key, [label]]) => (
          <button key={key} onClick={() => setTab(key)} className={`tab ${tab === key ? "tab-on" : ""}`}>{label}</button>
        ))}
        <span className="ml-auto text-faint">{list.length || ""}</span>
      </div>
      <TaskList tasks={list} empty={tab === "archived" ? "No archived tasks" : undefined} />
    </Page>
  );
}
