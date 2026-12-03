/* Mbunie AI: sign-in gate. Runs before app.js.
 * With the server: shows sign in / create account / confirm email / reset password until a session exists,
 * then loads app.js with window.MBUNIE.me = { user, can_code }.
 * Without a server (index.html opened as a file, or a static web server): loads app.js in demo mode. */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  window.MBUNIE = { me: null };

  function startApp() {
    document.getElementById("authRoot")?.remove();
    document.getElementById("app").hidden = false;
    for (const src of ["api.js", "app.js"]) {
      const s = document.createElement("script");
      s.src = src;
      s.async = false;
      document.body.appendChild(s);
    }
  }

  async function post(path, body) {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), j);
    return j;
  }

  function showAuth(cfg) {
    const theme = (() => { try { return JSON.parse(localStorage.getItem("bajuun.settings.v1") || "{}").theme; } catch { return null; } })();
    const dark = theme === "dark" || (theme !== "light" && !matchMedia("(prefers-color-scheme: light)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const root = document.createElement("div");
    root.id = "authRoot";
    root.className = "auth";
    document.body.appendChild(root);
    let state = { view: "signin", email: "" };

    const field = (name, label, type = "text", extra = "") =>
      `<label>${label}<input class="input" name="${name}" type="${type}" ${extra} required></label>`;
    const views = {
      signin: () => `
        <h1>Welcome back</h1><p class="sub">Sign in to Mbunie AI</p>
        ${field("email", "Email", "email", `autocomplete="email" value="${esc(state.email)}"`)}
        ${field("password", "Password", "password", 'autocomplete="current-password"')}
        <button class="primary">Sign in</button>
        <div class="links"><button type="button" data-go="forgot">Forgot password?</button>
        <span>No account? <button type="button" data-go="signup">Create one</button></span></div>`,
      signup: () => `
        <h1>Create your account</h1><p class="sub">${cfg.free_plan ? `Free plan: ${Number(cfg.free_plan.five_hour).toLocaleString()} tokens every 5 hours` : "Start chatting for free"}</p>
        ${field("name", "Full name", "text", 'autocomplete="name"')}
        ${field("email", "Email", "email", `autocomplete="email" value="${esc(state.email)}"`)}
        ${field("password", "Password (at least 8 characters)", "password", 'autocomplete="new-password" minlength="8"')}
        <button class="primary">Create account</button>
        <div class="links"><span>Already have an account? <button type="button" data-go="signin">Sign in</button></span></div>`,
      verify: () => `
        <h1>Check your email</h1><p class="sub">We sent a 6-digit code to <b>${esc(state.email)}</b></p>
        ${field("code", "Code", "text", 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"')}
        <button class="primary">Confirm email</button>
        <div class="links"><button type="button" data-resend="verify">Send a new code</button><button type="button" data-go="signin">Back</button></div>`,
      forgot: () => `
        <h1>Reset your password</h1><p class="sub">${cfg.email_enabled ? "We will email you a code" : "Ask the administrator to reset your password"}</p>
        ${field("email", "Email", "email", `autocomplete="email" value="${esc(state.email)}"`)}
        <button class="primary" ${cfg.email_enabled ? "" : "disabled"}>Send code</button>
        <div class="links"><button type="button" data-go="signin">Back to sign in</button></div>`,
      reset: () => `
        <h1>Choose a new password</h1><p class="sub">Enter the code sent to <b>${esc(state.email)}</b></p>
        ${field("code", "Code", "text", 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"')}
        ${field("password", "New password (at least 8 characters)", "password", 'autocomplete="new-password" minlength="8"')}
        <button class="primary">Save password and sign in</button>
        <div class="links"><button type="button" data-resend="reset">Send a new code</button><button type="button" data-go="signin">Back</button></div>`,
    };

    function draw(message = "", kind = "error") {
      root.innerHTML = `
        <div class="auth-bg" aria-hidden="true"></div>
        <form class="auth-card" novalidate>
          <div class="auth-brand"><img src="assets/logo-mark.png" alt=""><span>Mbunie <b>AI</b></span></div>
          ${views[state.view]()}
          <div class="auth-msg ${kind}" role="alert">${esc(message)}</div>
        </form>
        <p class="auth-foot">Mbunie AI · Mbunietech${cfg.support_email ? ` · <a href="mailto:${esc(cfg.support_email)}">${esc(cfg.support_email)}</a>` : ""}</p>`;
      root.querySelector("input")?.focus();
    }

    root.addEventListener("click", async (e) => {
      const go = e.target.closest("[data-go]");
      if (go) {
        state.email = root.querySelector('[name="email"]')?.value || state.email;
        state.view = go.dataset.go;
        return draw();
      }
      const resend = e.target.closest("[data-resend]");
      if (resend) {
        try { await post("/api/auth/resend", { email: state.email, purpose: resend.dataset.resend }); draw("A new code is on its way.", "ok"); }
        catch (err) { draw(err.message); }
      }
    });

    root.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.target;
      const data = Object.fromEntries(new FormData(form));
      if (!form.checkValidity()) return draw(state.view === "signup" && (data.password || "").length < 8
        ? "The password must have at least 8 characters." : "Please fill in every field.");
      const btn = form.querySelector("button.primary");
      btn.disabled = true;
      btn.textContent = "Please wait…";
      if (data.email) state.email = data.email.trim().toLowerCase();
      try {
        if (state.view === "signin") await post("/api/auth/login", data);
        else if (state.view === "signup") {
          const r = await post("/api/auth/register", data);
          if (r.verify) { state.view = "verify"; return draw("", "ok"); }
        } else if (state.view === "verify") await post("/api/auth/verify", { email: state.email, code: data.code });
        else if (state.view === "forgot") { await post("/api/auth/forgot", { email: state.email }); state.view = "reset"; return draw("If an account exists for this email, a code is on its way.", "ok"); }
        else if (state.view === "reset") await post("/api/auth/reset", { email: state.email, code: data.code, password: data.password });
        location.reload();
      } catch (err) {
        if (err.needs_verification) { state.view = "verify"; return draw("Confirm your email first. Use the code we sent, or ask for a new one."); }
        draw(err.message);
      }
    });
    draw();
  }

  (async () => {
    if (!location.protocol.startsWith("http")) return startApp();
    try {
      const r = await fetch("/api/auth/me");
      if (r.ok) { window.MBUNIE.me = await r.json(); return startApp(); }
      if (r.status === 401) {
        const cfg = await fetch("/api/auth/config").then((x) => x.json()).catch(() => ({}));
        return showAuth(cfg);
      }
    } catch { /* no Mbunie AI server: demo mode */ }
    startApp();
  })();
})();
