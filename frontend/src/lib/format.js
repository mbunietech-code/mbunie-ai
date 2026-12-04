export const initials = (name) => (name || "M").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export const short = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n || 0));

export const percentLeft = (b) => (b?.limit ? Math.max(0, Math.round(100 - (b.used / b.limit) * 100)) : 100);

// Reset times are shown in the service's time zone (East Africa Time), whatever the device's clock says.
export function resetText(ts, idle = "", tz = "Africa/Dar_es_Salaam") {
  if (!ts) return idle;
  const d = new Date(ts * 1000);
  const now = new Date();
  const day = (x) => x.toLocaleDateString("en-CA", { timeZone: tz });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });
  const zone = tz === "Africa/Dar_es_Salaam" ? " EAT" : "";
  if (day(d) === day(now)) return `Resets today at ${time}${zone}`;
  if (day(d) === day(new Date(now.getTime() + 86400000))) return `Resets tomorrow at ${time}${zone}`;
  if (d - now < 7 * 86400000) return `Resets ${d.toLocaleDateString("en-GB", { weekday: "long", timeZone: tz })} at ${time}${zone}`;
  return `Resets ${d.toLocaleDateString("en-GB", { timeZone: tz })} at ${time}${zone}`;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export const number = (n) => Number(n || 0).toLocaleString();

export function ago(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : `${d}d ago`;
}

export function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downscales an image so chats still fit in browser storage. */
export function readImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const canvas = Object.assign(document.createElement("canvas"), { width: img.width * scale, height: img.height * scale });
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(src);
      resolve({ name: file.name, url: canvas.toDataURL("image/jpeg", 0.82) });
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error("Could not read the image")); };
    img.src = src;
  });
}
