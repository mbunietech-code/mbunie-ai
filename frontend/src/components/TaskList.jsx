import { Link } from "react-router-dom";
import { useCode } from "../context/Code";
import { ago } from "../lib/format";
import { selected, taskStatus, versionDiffs } from "../lib/tasks";
import useTaskActions from "../lib/useTaskActions";
import Icon from "./Icon";
import { Badge, DiffStat, TaskBadge } from "./ui";

export default function TaskList({ tasks, empty = "Your tasks will show up here" }) {
  const code = useCode();
  const actions = useTaskActions();
  if (!tasks.length) return <div className="grid place-items-center gap-2 py-10 text-faint"><Icon name="code" className="h-6 w-6" />{empty}</div>;
  return (
    <ul className="divide-y divide-line">
      {[...tasks].sort((a, b) => b.updated - a.updated).map((t) => (
        <li key={t.id} className="flex items-center gap-2 py-1">
          <Link to={`/task/${t.id}`} className="min-w-0 flex-1 rounded-lg px-2 py-2 text-left hover:bg-hover">
            <b className="block truncate font-medium">{t.title}</b>
            <small className="block truncate text-faint">
              {[ago(t.updated), code.envById(t.envId).name, t.branch, t.attempts > 1 && `${t.attempts} versions`, t.goal && "Goal", t.parent && "Fork", t.automation && "Automation"].filter(Boolean).join(" · ")}
            </small>
          </Link>
          <TaskBadge status={taskStatus(t)} />
          {t.pr && <Badge>{t.pr.number ? `PR #${t.pr.number}` : "Committed"}</Badge>}
          <DiffStat diffs={versionDiffs(selected(t))} />
          <button className="icon-btn" onClick={() => actions.archive(t)} aria-label={t.archived ? "Restore" : "Archive"} title={t.archived ? "Restore" : "Archive"}><Icon name="archive" /></button>
          {t.archived && <button className="icon-btn" onClick={() => actions.remove(t)} aria-label="Delete" title="Delete"><Icon name="trash" /></button>}
        </li>
      ))}
    </ul>
  );
}
