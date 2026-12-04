import { call } from "./http";

export default function useLogout() {
  return async () => {
    try { await call("/auth/logout", {}); } catch { /* the session may already be gone */ }
    location.reload();
  };
}
