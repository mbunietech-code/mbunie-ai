/** JSON request to the server. GET without a body, POST with one. */
export async function call(path, body) {
  const r = await fetch("/api" + path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(json.error || `Error ${r.status}`), json);
  return json;
}
