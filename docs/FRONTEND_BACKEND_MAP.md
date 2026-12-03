# Frontend ↔ backend map

Where each endpoint is handled and who calls it. All paths start with `/api`. Details are in [API.md](API.md).

✅ connected in React · ❌ not yet in React. Line numbers are correct when written and move as code changes.

## Health and information

| Endpoint | Backend | Original UI | React |
|---|---|---|---|
| `GET /health` | [mbunie_server.py:1679](../server/mbunie_server.py#L1679) | [app.js:2657](../app.js#L2657) | Not needed yet |
| `GET /models` | [mbunie_server.py:1697](../server/mbunie_server.py#L1697) | [api.js:89](../api.js#L89) | ✅ [App.jsx:72](../frontend/src/context/App.jsx#L72) |
| `GET /about` | [mbunie_server.py:1700](../server/mbunie_server.py#L1700) | [api.js:91](../api.js#L91) | ❌ |
| `GET /plans` | [mbunie_server.py:1684](../server/mbunie_server.py#L1684) | [app.js:1646](../app.js#L1646) | ❌ |

## Accounts

| Endpoint | Backend | Original UI | React |
|---|---|---|---|
| `GET /auth/config` | [mbunie_server.py:1681](../server/mbunie_server.py#L1681) | [auth.js:131](../auth.js#L131) | ✅ [App.jsx:26](../frontend/src/App.jsx#L26) |
| `GET /auth/me` | [mbunie_server.py:1687](../server/mbunie_server.py#L1687) | [auth.js:128](../auth.js#L128) | ✅ [App.jsx:23](../frontend/src/App.jsx#L23) |
| `POST /auth/register` | [mbunie_server.py:1752](../server/mbunie_server.py#L1752) | [auth.js:111](../auth.js#L111) | ✅ [AuthPage.jsx:38](../frontend/src/pages/AuthPage.jsx#L38) |
| `POST /auth/verify` | [mbunie_server.py:1756](../server/mbunie_server.py#L1756) | [auth.js:113](../auth.js#L113) | ✅ [AuthPage.jsx:40](../frontend/src/pages/AuthPage.jsx#L40) |
| `POST /auth/resend` | [mbunie_server.py:1758](../server/mbunie_server.py#L1758) | [auth.js:93](../auth.js#L93) | ✅ [AuthPage.jsx:56](../frontend/src/pages/AuthPage.jsx#L56) |
| `POST /auth/login` | [mbunie_server.py:1766](../server/mbunie_server.py#L1766) | [auth.js:109](../auth.js#L109) | ✅ [AuthPage.jsx:36](../frontend/src/pages/AuthPage.jsx#L36) |
| `POST /auth/forgot` | [mbunie_server.py:1761](../server/mbunie_server.py#L1761) | [auth.js:114](../auth.js#L114) | ✅ [AuthPage.jsx:42](../frontend/src/pages/AuthPage.jsx#L42) |
| `POST /auth/reset` | [mbunie_server.py:1764](../server/mbunie_server.py#L1764) | [auth.js:115](../auth.js#L115) | ✅ [AuthPage.jsx:44](../frontend/src/pages/AuthPage.jsx#L44) |
| `POST /auth/logout` | [mbunie_server.py:1770](../server/mbunie_server.py#L1770) | [app.js:1599](../app.js#L1599) | ✅ [Layout.jsx:42](../frontend/src/components/Layout.jsx#L42) |
| `POST /auth/profile` | [mbunie_server.py:1776](../server/mbunie_server.py#L1776) | [app.js:1632](../app.js#L1632) | ❌ |
| `POST /auth/password` | [mbunie_server.py:1773](../server/mbunie_server.py#L1773) | [app.js:1637](../app.js#L1637) | ❌ |
| `POST /upgrade` | [mbunie_server.py:1717](../server/mbunie_server.py#L1717) | [app.js:2421](../app.js#L2421) | ❌ |

## Chat

| Endpoint | Backend | Original UI | React |
|---|---|---|---|
| `POST /chat` | [mbunie_server.py:1901](../server/mbunie_server.py#L1901) | [api.js:59](../api.js#L59) | ✅ [App.jsx:111](../frontend/src/context/App.jsx#L111) |

## Code agent

| Endpoint | Backend | Original UI | React |
|---|---|---|---|
| `POST /run` | [mbunie_server.py:1913](../server/mbunie_server.py#L1913) | [api.js:54](../api.js#L54) | ❌ |
| `POST /approve` | [mbunie_server.py:1730](../server/mbunie_server.py#L1730) | [api.js:134](../api.js#L134) | ❌ |
| `POST /apply` | [mbunie_server.py:1741](../server/mbunie_server.py#L1741) | [api.js:94](../api.js#L94) | ❌ |
| `POST /pr` | [mbunie_server.py:1739](../server/mbunie_server.py#L1739) | [api.js:77](../api.js#L77) | ❌ |
| `GET /projects` | [mbunie_server.py:1702](../server/mbunie_server.py#L1702) | [api.js:90](../api.js#L90) | ✅ [ProjectsPage.jsx:20](../frontend/src/pages/ProjectsPage.jsx#L20) |
| `POST /projects/clone` | [mbunie_server.py:1743](../server/mbunie_server.py#L1743) | [api.js:328](../api.js#L328) | ✅ [ProjectsPage.jsx:46](../frontend/src/pages/ProjectsPage.jsx#L46) |
| `POST /projects/upload` | [mbunie_server.py:1643](../server/mbunie_server.py#L1643) | [api.js:340](../api.js#L340) | ✅ [ProjectsPage.jsx:77](../frontend/src/pages/ProjectsPage.jsx#L77) |

## Admin

| Endpoint | Backend | Original UI | React |
|---|---|---|---|
| `GET /admin/users` | [mbunie_server.py:1695](../server/mbunie_server.py#L1695) | [app.js:1730](../app.js#L1730) | ❌ |
| `POST /admin/user` | [mbunie_server.py:1782](../server/mbunie_server.py#L1782) | [app.js:1883](../app.js#L1883) | ❌ |
| `POST /admin/reset-password` | [mbunie_server.py:1810](../server/mbunie_server.py#L1810) | [app.js:1905](../app.js#L1905) | ❌ |
| `POST /admin/delete` | [mbunie_server.py:1812](../server/mbunie_server.py#L1812) | [app.js:1913](../app.js#L1913) | ❌ |
| `GET /admin/knowledge` | [mbunie_server.py:1691](../server/mbunie_server.py#L1691) | [app.js:1772](../app.js#L1772) | ❌ |
| `POST /admin/knowledge/learn` | [mbunie_server.py:1787](../server/mbunie_server.py#L1787) | [app.js:1845](../app.js#L1845) | ❌ |
| `POST /admin/knowledge/delete` | [mbunie_server.py:1807](../server/mbunie_server.py#L1807) | [app.js:1860](../app.js#L1860) | ❌ |

## Status

React uses **14 of 31** endpoints.

## Frontend files that talk to the server

| File | Role |
|---|---|
| [lib/http.js](../frontend/src/lib/http.js) | `call(path, body)`: JSON requests. GET without a body, POST with one |
| [lib/api.js](../frontend/src/lib/api.js) | Streaming, models and Code functions, plus demo mode. A copy of [api.js](../api.js): a fix in one is needed in the other |
| [vite.config.mjs](../frontend/vite.config.mjs) | Proxies `/api` to the Python server |

## Adding a missing feature in React

1. Read the endpoint in [API.md](API.md).
2. Look at how the original UI calls it (link above).
3. Use `call()` for JSON, or the matching function in `lib/api.js` for streaming and uploads.
4. Change the ❌ to ✅ here.
