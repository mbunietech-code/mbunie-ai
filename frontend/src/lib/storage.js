/** Same keys as the original app: each signed-in user gets their own storage. */
export const storageKeys = (me) => {
  const ns = me ? `u${me.user.id}.` : "";
  return { chats: `bajuun.${ns}chats.v1`, settings: `bajuun.${ns}settings.v1`, plugins: `bajuun.${ns}integrations.v1` };
};

export function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
