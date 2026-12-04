/** JSON request to the server. GET without a body, POST with one. */
export async function call(path, body) {
  const r = await fetch("/api" + path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({}));
  // The session ended while the app was open: show the sign-in screen again.
  if (r.status === 401 && json.auth && !path.startsWith("/auth/")) location.reload();
  if (!r.ok) throw Object.assign(new Error(json.error || `Error ${r.status}`), json);
  return json;
}
