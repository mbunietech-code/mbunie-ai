# Frontend ↔ backend map

Where each endpoint is handled and who calls it. All paths start with `/api`. Details are in [API.md](API.md).

Line numbers are correct when written and move as code changes.

## Health and information

| Endpoint | Backend | Frontend |
|---|---|---|
| `GET /health` | [mbunie_server.py:1679](../server/mbunie_server.py#L1679) | Not needed by the UI (`ping()` in lib/api.js) |
| `GET /models` | [mbunie_server.py:1697](../server/mbunie_server.py#L1697) | [api.js:88](../frontend/src/lib/api.js#L88) |
| `GET /about` | [mbunie_server.py:1700](../server/mbunie_server.py#L1700) | [api.js:90](../frontend/src/lib/api.js#L90) |
| `GET /plans` | [mbunie_server.py:1684](../server/mbunie_server.py#L1684) | [AdminPage.jsx:32](../frontend/src/pages/AdminPage.jsx#L32) |

## Accounts

| Endpoint | Backend | Frontend |
|---|---|---|
| `GET /auth/config` | [mbunie_server.py:1681](../server/mbunie_server.py#L1681) | [App.jsx:52](../frontend/src/App.jsx#L52) |
| `GET /auth/me` | [mbunie_server.py:1687](../server/mbunie_server.py#L1687) | [App.jsx:49](../frontend/src/App.jsx#L49) |
| `POST /auth/register` | [mbunie_server.py:1752](../server/mbunie_server.py#L1752) | [AuthPage.jsx:38](../frontend/src/pages/AuthPage.jsx#L38) |
| `POST /auth/verify` | [mbunie_server.py:1756](../server/mbunie_server.py#L1756) | [AuthPage.jsx:40](../frontend/src/pages/AuthPage.jsx#L40) |
| `POST /auth/resend` | [mbunie_server.py:1758](../server/mbunie_server.py#L1758) | [AuthPage.jsx:56](../frontend/src/pages/AuthPage.jsx#L56) |
| `POST /auth/login` | [mbunie_server.py:1766](../server/mbunie_server.py#L1766) | [AuthPage.jsx:36](../frontend/src/pages/AuthPage.jsx#L36) |
| `POST /auth/forgot` | [mbunie_server.py:1761](../server/mbunie_server.py#L1761) | [AuthPage.jsx:42](../frontend/src/pages/AuthPage.jsx#L42) |
| `POST /auth/reset` | [mbunie_server.py:1764](../server/mbunie_server.py#L1764) | [AuthPage.jsx:44](../frontend/src/pages/AuthPage.jsx#L44) |
| `POST /auth/logout` | [mbunie_server.py:1770](../server/mbunie_server.py#L1770) | [useLogout.js:5](../frontend/src/lib/useLogout.js#L5) |
| `POST /auth/profile` | [mbunie_server.py:1776](../server/mbunie_server.py#L1776) | [ProfilePage.jsx:22](../frontend/src/pages/ProfilePage.jsx#L22) |
| `POST /auth/password` | [mbunie_server.py:1773](../server/mbunie_server.py#L1773) | [ProfilePage.jsx:27](../frontend/src/pages/ProfilePage.jsx#L27) |
| `POST /upgrade` | [mbunie_server.py:1717](../server/mbunie_server.py#L1717) | [UpgradePage.jsx:23](../frontend/src/pages/UpgradePage.jsx#L23) |

## Chat

| Endpoint | Backend | Frontend |
|---|---|---|
| `POST /chat` | [mbunie_server.py:1901](../server/mbunie_server.py#L1901) | [api.js:58](../frontend/src/lib/api.js#L58) |

## Code agent

| Endpoint | Backend | Frontend |
|---|---|---|
| `POST /run` | [mbunie_server.py:1913](../server/mbunie_server.py#L1913) | [api.js:53](../frontend/src/lib/api.js#L53) |
| `POST /approve` | [mbunie_server.py:1730](../server/mbunie_server.py#L1730) | [api.js:133](../frontend/src/lib/api.js#L133) |
| `POST /apply` | [mbunie_server.py:1741](../server/mbunie_server.py#L1741) | [api.js:93](../frontend/src/lib/api.js#L93) |
| `POST /pr` | [mbunie_server.py:1739](../server/mbunie_server.py#L1739) | [api.js:76](../frontend/src/lib/api.js#L76) |
| `GET /projects` | [mbunie_server.py:1702](../server/mbunie_server.py#L1702) | [api.js:89](../frontend/src/lib/api.js#L89) |
| `POST /projects/clone` | [mbunie_server.py:1743](../server/mbunie_server.py#L1743) | [api.js:327](../frontend/src/lib/api.js#L327) |
| `POST /projects/upload` | [mbunie_server.py:1643](../server/mbunie_server.py#L1643) | [api.js:339](../frontend/src/lib/api.js#L339) |

## Admin

| Endpoint | Backend | Frontend |
|---|---|---|
| `GET /admin/users` | [mbunie_server.py:1695](../server/mbunie_server.py#L1695) | [AdminPage.jsx:28](../frontend/src/pages/AdminPage.jsx#L28) |
| `POST /admin/user` | [mbunie_server.py:1782](../server/mbunie_server.py#L1782) | [AdminPage.jsx:77](../frontend/src/pages/AdminPage.jsx#L77) |
| `POST /admin/reset-password` | [mbunie_server.py:1810](../server/mbunie_server.py#L1810) | [AdminPage.jsx:43](../frontend/src/pages/AdminPage.jsx#L43) |
| `POST /admin/delete` | [mbunie_server.py:1812](../server/mbunie_server.py#L1812) | [AdminPage.jsx:79](../frontend/src/pages/AdminPage.jsx#L79) |
| `GET /admin/knowledge` | [mbunie_server.py:1691](../server/mbunie_server.py#L1691) | [KnowledgePage.jsx:92](../frontend/src/pages/KnowledgePage.jsx#L92) |
| `POST /admin/knowledge/learn` | [mbunie_server.py:1787](../server/mbunie_server.py#L1787) | [KnowledgePage.jsx:32](../frontend/src/pages/KnowledgePage.jsx#L32) |
| `POST /admin/knowledge/delete` | [mbunie_server.py:1807](../server/mbunie_server.py#L1807) | [KnowledgePage.jsx:104](../frontend/src/pages/KnowledgePage.jsx#L104) |

## Frontend files that talk to the server

| File | Role |
|---|---|
| [lib/http.js](../frontend/src/lib/http.js) | `call(path, body)`: JSON requests. GET without a body, POST with one |
| [lib/api.js](../frontend/src/lib/api.js) | Streaming, models, projects and Code actions, plus demo mode |
| [vite.config.mjs](../frontend/vite.config.mjs) | Proxies `/api` to the Python server during development |

## Adding a feature

1. Read the endpoint in [API.md](API.md).
2. Use `call()` for JSON, or the matching function in `lib/api.js` for streaming and uploads.
3. Add it to this map.
