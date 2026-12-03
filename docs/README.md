# Mbunie AI: developer docs

For the frontend developer and the backend developer. The API is the agreement between the two of you.

| File | What it answers |
|---|---|
| [API.md](API.md) | What each endpoint accepts and returns |
| [FRONTEND_BACKEND_MAP.md](FRONTEND_BACKEND_MAP.md) | Where each endpoint lives in the backend and who calls it in the frontend |
| [check_api.py](check_api.py) | Are all server endpoints documented? |

## Who owns what

| Part | Folder | Owner |
|---|---|---|
| React + Tailwind frontend | `frontend/` | Frontend developer |
| Python server | `server/` | Backend developer |
| Original plain-JavaScript UI | `index.html`, `app.js`, `api.js`, `auth.js`, `styles.css` | Frontend developer (until React replaces it) |
| API documentation | `docs/` | Both |

## How they connect

```
Browser ──> Vite dev server :5173 ──(/api/* proxy)──> Python server :8765 ──> Ollama :11434 / Claude / OpenAI
```

- The frontend always calls **relative** URLs such as `/api/chat`. Never hard-code the server address.
- The proxy is in `frontend/vite.config.mjs`. It must not rewrite the `Host` header (no `changeOrigin: true`),
  or the server refuses every POST as cross-site.
- Sign-in is a cookie (`mbunie_session`, HttpOnly, SameSite=Strict). The browser sends it by itself;
  the frontend never reads or stores a token.
- The server has no CORS support. A frontend on another origin needs a reverse proxy that serves both
  under one address, and that host name listed in `public_hosts` in `server/config.json`.

## Run both

Backend (from `mbunie-ai/`):

```bash
python3 server/mbunie_server.py                              # http://127.0.0.1:8765
python3 server/mbunie_server.py --set-password you@example.com   # create an account, or set its password
```

Superadmin accounts are the emails listed under `superadmins` in `server/config.json`.
Local models need Ollama (`ollama serve`).

Frontend (from `mbunie-ai/frontend/`):

```bash
npm install
npm run dev                                                   # http://localhost:5173
```

### Working without the other side

- **Frontend without a backend:** with the Python server off, the app opens in demo mode with simulated chat replies.
  Account and admin endpoints are not simulated.
- **Backend without a frontend:** use curl and a cookie file:

```bash
H=http://127.0.0.1:8765
curl -c cookies.txt -H 'Content-Type: application/json' \
     -d '{"email":"you@example.com","password":"your-password"}' $H/api/auth/login
curl -b cookies.txt $H/api/models
curl -N -b cookies.txt -H 'Content-Type: application/json' \
     -d '{"model":"ollama:nova:latest","messages":[{"role":"user","content":"Hello"}]}' $H/api/chat
```

Do not commit `cookies.txt`: it holds a live session.

## Changing the API

1. Agree on the change first: path, request, response and errors.
2. Update [API.md](API.md) and [FRONTEND_BACKEND_MAP.md](FRONTEND_BACKEND_MAP.md) in the same commit as the code.
3. Prefer adding fields. Renaming or removing one breaks the other side: change both together.
4. Run `python3 docs/check_api.py`. It fails if a server endpoint is missing from API.md.
   It checks paths only, not fields.

## Reporting a problem to each other

Include the method and path, the request body (remove passwords, codes and keys), the status code,
the response body and the server's terminal line for that request.
