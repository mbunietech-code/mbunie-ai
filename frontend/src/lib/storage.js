/** Same keys as the original app: each signed-in user gets their own storage. */
export const storageKeys = (me) => {
  const ns = me ? `u${me.user.id}.` : "";
  return {
    chats: `bajuun.${ns}chats.v1`, settings: `bajuun.${ns}settings.v1`, plugins: `bajuun.${ns}integrations.v1`,
    tasks: `bajuun.${ns}tasks.v2`, envs: `bajuun.${ns}envs.v1`, autos: `bajuun.${ns}automations.v1`, usage: `bajuun.${ns}usage.v1`,
  };
};

export function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/** One line per chat reply or agent run, for the usage chart in Settings. */
export const recordUsage = (key, entry) => write(key, [...read(key, []), entry].slice(-2000));
