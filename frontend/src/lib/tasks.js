/* Pure helpers for Code tasks. A task has one or more versions (parallel attempts); a version has turns. */
export const PERMS = { readonly: "Read only", ask: "Ask before commands", auto: "Auto (workspace)", full: "Full access" };
export const LOCATIONS = { local: "Local", worktree: "Worktree", cloud: "Cloud" };
export const EFFORTS = { low: "Low", medium: "Medium", high: "High" };
export const ATTEMPTS = { 1: "1x", 2: "2x", 3: "3x", 4: "4x" };
export const KIND_LABEL = { ask: "Ask", code: "Code", review: "Review" };
export const KIND_ICON = { ask: "chat", code: "code", review: "review" };
export const SCHEDULES = { hourly: "Every hour", daily: "Every day", weekdays: "Weekdays", weekly: "Every week" };
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const lastTurn = (version) => version.turns[version.turns.length - 1];
export const selected = (task) => task.versions[task.sel || 0];

export function versionDiffs(version) {
  const map = new Map();
  for (const turn of version.turns) for (const d of turn.diffs || []) map.set(d.path, d);
  const off = new Set(version.discarded || []);
  return [...map.values()].map((d) => ({ ...d, discarded: off.has(d.path) }));
}

export function stats(diffs) {
  let added = 0, removed = 0, files = 0;
  for (const file of diffs) {
    if (file.discarded) continue;
    files++;
    for (const line of file.patch.split("\n")) {
      if (line.startsWith("+")) added++;
      else if (line.startsWith("-")) removed++;
    }
  }
  return { added, removed, files };
}

export function versionStatus(version) {
  const turn = lastTurn(version);
  if (!turn) return "done";
  if ((turn.approvals || []).some((a) => a.state === "pending")) return "waiting";
  return turn.status;
}

export function taskStatus(task) {
  const all = task.versions.map(versionStatus);
  return ["waiting", "running", "error", "stopped"].find((s) => all.includes(s)) || "done";
}

export function buildPatch(diffs) {
  return diffs.filter((f) => !f.discarded).map((f) => {
    const a = f.status === "A" ? "/dev/null" : `a/${f.path}`;
    const b = f.status === "D" ? "/dev/null" : `b/${f.path}`;
    return `diff --git a/${f.path} b/${f.path}\n--- ${a}\n+++ ${b}\n${f.patch}\n`;
  }).join("");
}

export function nextRun(auto, from) {
  if (auto.schedule === "hourly") return from + 3600000;
  const [h, m] = (auto.time || "09:00").split(":").map(Number);
  const d = new Date(from);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= from) d.setDate(d.getDate() + 1);
  for (let i = 0; i < 8; i++) {
    const day = d.getDay();
    if (auto.schedule === "daily" || (auto.schedule === "weekdays" && day > 0 && day < 6) || (auto.schedule === "weekly" && day === +auto.day)) break;
    d.setDate(d.getDate() + 1);
  }
  return d.getTime();
}
