import { useNavigate } from "react-router-dom";
import { useCode } from "../context/Code";
import { useToast } from "../context/Toast";

/** Task actions that also move the reader or tell them what happened. */
export default function useTaskActions() {
  const code = useCode();
  const toast = useToast();
  const navigate = useNavigate();
  return {
    archive(task, leave) {
      const next = !task.archived;
      code.setArchived(task, next);
      if (!next) return toast("Task restored");
      if (leave) navigate("/code");
      toast("Task archived", { label: "Undo", run: () => { code.setArchived(task, false); if (leave) navigate(`/task/${task.id}`); } });
    },
    fork(task, turnIndex = task.versions[task.sel || 0].turns.length - 1) {
      const copy = code.fork(task, turnIndex);
      toast("Forked into a new task");
      navigate(`/task/${copy.id}`);
    },
    remove(task) {
      if (confirm("Delete this task permanently?")) code.remove(task);
    },
  };
}
