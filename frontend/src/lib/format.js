export const initials = (name) => (name || "M").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export const short = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n || 0));

export const percentLeft = (b) => (b?.limit ? Math.max(0, Math.round(100 - (b.used / b.limit) * 100)) : 100);

export function resetText(ts, idle = "", tz = "Africa/Dar_es_Salaam") {
  if (!ts) return idle;
  const when = new Date(ts * 1000).toLocaleString("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: tz });
  return `Resets ${when}${tz === "Africa/Dar_es_Salaam" ? " EAT" : ""}`;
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
