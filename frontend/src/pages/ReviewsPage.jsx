import { useState } from "react";
import { useCode } from "../context/Code";
import Page from "../components/Page";
import TaskComposer from "../components/TaskComposer";
import TaskList from "../components/TaskList";
import { PageHeader } from "../components/ui";

export default function ReviewsPage() {
  const code = useCode();
  const [text, setText] = useState("");
  return (
    <Page wide="max-w-3xl">
      <PageHeader title="Code review">Mbunie AI reads the changes and reports findings without modifying your files.</PageHeader>
      <TaskComposer review text={text} setText={setText} placeholder="What should be reviewed? A branch, commit SHA, PR URL, or focus areas (security, performance…)" />
      <h2 className="pt-4 text-xs font-medium text-faint">Reviews</h2>
      <TaskList tasks={code.data.tasks.filter((t) => !t.archived && t.kind === "review")} />
    </Page>
  );
}
