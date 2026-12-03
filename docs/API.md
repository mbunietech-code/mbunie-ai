# Mbunie AI: API reference

Base path: `/api`. Implemented in `server/mbunie_server.py`, with accounts in `server/auth.py`.

## Rules for every request

| Rule | Detail |
|---|---|
| Format | JSON in and out, except the streaming endpoints and the ZIP upload |
| POST header | `Content-Type: application/json` (upload: `application/zip`), even when the body is `{}` |
| Authentication | Session cookie `mbunie_session`, valid for 30 days |
| Same origin | A POST with an `Origin` header must match `Host` |
| Host | Must be this computer's name or address, or listed in `public_hosts` |
| Query strings | Only where shown below. POST routes do not accept extra ones |

**Access levels** used below: **Public** (no sign-in), **User** (signed in), **Code** (signed in and allowed to use Code:
`code_access: "all"` in the config, or a superadmin), **Admin** (superadmin).

## Errors

```json
{ "error": "Message that can be shown to the person" }
```

| Status | Meaning | Extra fields |
|---|---|---|
| 400 | Invalid input or the action failed | |
| 401 | Not signed in, or wrong password | `auth: true` when there is no session: show the sign-in screen |
| 402 | Token limit reached (`/chat`, `/run`) | `usage` |
| 403 | Not allowed, unknown host or cross-site request | `needs_verification: true` on login before the email is confirmed |
| 404 | Not found. An unknown GET path may return an HTML page instead of JSON | |
| 409 | An account with this email already exists | |
| 413 | Upload too large | |
| 415 | Wrong `Content-Type` | |
| 429 | Too many login attempts or codes | |
| 502 | The email could not be sent | |
| 503 | Email features are not set up | |

## Shared objects

### Me
Returned by `/auth/me`, `/auth/login`, `/auth/verify`, `/auth/reset` and `/auth/profile`.

```json
{
  "user": { "id": 2, "email": "user@example.com", "name": "User Test", "role": "user",
            "unlimited": false, "verified": true, "disabled": false, "plan": null,
            "created": 1796335310.94, "last_login": 1796335312.07 },
  "usage": "see Usage",
  "can_code": true
}
```

`role` is `"user"` or `"superadmin"`. The user object also carries `tokens`, `five_hour_limit`, `weekly_limit`,
`window_start` and `usage_reset_at`; read limits from `usage` instead. All times are Unix seconds.

### Usage

```json
{
  "unlimited": false, "timezone": "Africa/Dar_es_Salaam", "plan": "Free", "plan_id": "free",
  "five_hour": { "used": 0, "limit": 30000, "resets_at": null },
  "weekly":    { "used": 0, "limit": 200000, "resets_at": 1796677200.0 }
}
```

For a superadmin it is only `{ "unlimited": true, "plan": "Superadmin" }`.
`five_hour.resets_at` is `null` until the first message of a window.

## Health and information

| Method and path | Access | Response |
|---|---|---|
| `GET /api/health` | Public | `{ "ok": true, "server": "mbunie-ai" }` |
| `GET /api/models` | User | `{ "models": [{ "id", "name", "provider", "detail" }], "default", "chat_default" }` |
| `GET /api/about` | User | `{ "name", "model_name", "owner", "developer", "about", "default", "models": [{ "id", "name", "role" }] }` |
| `GET /api/plans` | User | `{ "plans": [{ "id", "name", "price", "five_hour", "weekly", "features": [] }], "support_email", "email_enabled" }` |

Model ids look like `provider:model`, for example `ollama:nova:latest`. `models` is empty when Ollama is off
and no API key is set.

## Accounts

| Method and path | Access | Request body | Response |
|---|---|---|---|
| `GET /api/auth/config` | Public | | `{ "email_enabled", "support_email", "free_plan" }` |
| `GET /api/auth/me` | Public | | Me, or 401 without a session |
| `POST /api/auth/register` | Public | `{ "email", "name", "password" }` | `{ "verify": true, "email" }` when a code was emailed; otherwise Me and a cookie |
| `POST /api/auth/verify` | Public | `{ "email", "code" }` | Me and a cookie |
| `POST /api/auth/resend` | Public | `{ "email", "purpose": "verify" \| "reset" }` | `{ "ok": true }` |
| `POST /api/auth/login` | Public | `{ "email", "password" }` | Me and a cookie |
| `POST /api/auth/forgot` | Public | `{ "email" }` | `{ "ok": true }`, whether or not the account exists |
| `POST /api/auth/reset` | Public | `{ "email", "code", "password" }` | Me and a cookie; other sessions end |
| `POST /api/auth/logout` | User | `{}` | `{ "ok": true }` and the cookie is cleared |
| `POST /api/auth/profile` | User | `{ "name" }` | Me |
| `POST /api/auth/password` | User | `{ "current", "new" }` | `{ "ok": true }` |
| `POST /api/upgrade` | User | `{ "plan", "note" }` | `{ "ok": true, "message" }` |

Passwords need 8 to 200 characters. Codes have 6 digits. Eight failed logins from one address within
10 minutes give 429.

## Chat (streaming)

### `POST /api/chat` (User)

```json
{
  "model": "ollama:nova:latest",
  "messages": [ { "role": "user", "content": "Hello", "images": ["data:image/jpeg;base64,..."] } ],
  "instructions": "Answer briefly",
  "memory": ["I live in Tanzania"],
  "web": true
}
```

The last message must have role `user`. Send the whole conversation each time: the server does not store chats.

### How streaming works

The response is `text/event-stream` read from a **POST**, so use `fetch` and read the body
(`EventSource` cannot send POST). Each event is:

```
event: token
data: {"text": "Hel"}

```

A blank line ends an event, and `data` is one line of JSON.

| Event | Data | Frontend should |
|---|---|---|
| `status` | `{ "text" }` | Show progress, for example "Searching the web" |
| `sources` | `{ "items": [{ "n", "title", "url", "kind" }] }` | Show numbered sources |
| `token` | `{ "text" }` | Append to the reply |
| `usage` | `{ "tokens", "usage" }` | Update the limits |
| `done` | `{}` | Finish |
| `error` | `{ "text" }` | Show the error and finish |

Failures **before** the stream starts (401, 402) are ordinary JSON errors. Failures **during** it arrive as an
`error` event with HTTP status 200. To stop a reply, abort the request.

## Code agent

All endpoints in this section need **Code** access.

### `POST /api/run` (streaming)

`task` and `prompt` (or `images`) are required.

```json
{
  "task": "a1b2c3d4", "attempt": 0, "prompt": "Add a contact form",
  "kind": "code", "model": "ollama:baju:latest", "effort": "medium",
  "branch": "main", "location": "worktree", "permissions": "ask",
  "web": false, "goal": "", "images": [], "instructions": "", "memory": [],
  "environment": { "name": "my-app", "repo": "", "setup": "", "internet": false, "instructions": "" },
  "mcp": [], "skills": [], "history": [ { "role": "user", "content": "..." } ]
}
```

| Field | Values |
|---|---|
| `kind` | `ask`, `code`, `review` |
| `location` | `local`, `worktree`, `cloud` (runs as a worktree on this server) |
| `permissions` | `readonly`, `ask`, `auto`, `full` |
| `effort` | `low`, `medium`, `high` |

Events, in addition to `token`, `usage`, `done` and `error`:

| Event | Data | Frontend should |
|---|---|---|
| `step` | `{ "text" }` | Add a line to the work log |
| `log` | `{ "text" }` | Add terminal output |
| `note` | `{ "text" }` | Add an information line |
| `plan` | `{ "items": [{ "text", "status": "pending" \| "in_progress" \| "done" }] }` | Replace the checklist |
| `retract` | `{}` | Move the text streamed since the last tool call into the work log |
| `diff` | `{ "path", "status": "A" \| "M" \| "D", "patch" }` | Show or replace that file's diff |
| `approval` | `{ "id", "action", "detail" }` | Ask the person, then call `/api/approve` |

### Other Code endpoints

| Method and path | Request | Response |
|---|---|---|
| `POST /api/approve` | `{ "id", "allow" }` (the frontend also sends `task`, `attempt`) | `{ "ok": true }`, or `{ "ok": false }` with 404 if the approval is gone |
| `POST /api/apply` | `{ "task", "attempt" }` | `{ "ok": true, "message" }` |
| `POST /api/pr` | `{ "task", "attempt", "title", "draft" }` | `{ "url", "number", "branch" }`, or `{ "local": true, "branch", "commit", "message" }` without GitHub |
| `GET /api/projects` | | `{ "projects": [Project], "projects_dir" }` |
| `POST /api/projects/clone` | `{ "url", "name", "branch" }` | `{ "project": Project }`. Members may use public `https://` URLs only |
| `POST /api/projects/upload?name=my-app` | Raw ZIP bytes, `Content-Type: application/zip` | `{ "project": Project }` |

**Project:** `{ "name", "path", "branches": [], "git": true }`

An unanswered approval counts as refused after 30 minutes. The upload limit is `max_upload_mb` (300 by default).

## Admin

All need **Admin** access.

| Method and path | Request | Response |
|---|---|---|
| `GET /api/admin/users` | | `{ "users": [User + "used", "requests", "usage"], "stats": { "users", "active_today", "tokens_today", "tokens_total", "superadmins" } }` |
| `POST /api/admin/user` | `{ "id", "name"?, "disabled"?, "plan"?, "five_hour_limit"?, "weekly_limit"?, "reset_usage"? }` | `{ "user" }`. A limit of `0` means the plan's limit |
| `POST /api/admin/reset-password` | `{ "id" }` | `{ "password" }`: a temporary password, shown once |
| `POST /api/admin/delete` | `{ "id" }` | `{ "ok": true }` |
| `GET /api/admin/knowledge?q=text` | `q` is optional | `{ "docs": [{ "id", "url", "title", "kind", "added", "added_by", "chars" }], "stats": { "documents", "passages", "characters" }, "auto_learn", "brave" }` |
| `POST /api/admin/knowledge/learn` | One of `{ "url" }`, `{ "site", "name", "pages" }`, `{ "text", "title" }`, `{ "topic" }` | `{ "learned": [{ "title", "url", "passages" }] }` |
| `POST /api/admin/knowledge/delete` | `{ "id" }` | `{ "ok": true }` |

Superadmins cannot be disabled, deleted or given a new password through the API.
Learning a whole site reads up to 300 pages and can take several minutes.
