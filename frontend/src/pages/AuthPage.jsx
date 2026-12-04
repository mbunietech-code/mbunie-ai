import { useState } from "react";
import { call } from "../lib/http";

const NAME = { name: "name", label: "Full name", autoComplete: "name" };
const EMAIL = { name: "email", label: "Email", type: "email", autoComplete: "email" };
const CODE = { name: "code", label: "Code", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 6 };
const NEW_PASSWORD = { name: "password", label: "Password (at least 8 characters)", type: "password", autoComplete: "new-password", minLength: 8 };

const VIEWS = {
  signin: { title: "Welcome back", button: "Sign in", fields: [EMAIL, { name: "password", label: "Password", type: "password", autoComplete: "current-password" }] },
  signup: { title: "Create your account", button: "Create account", fields: [NAME, EMAIL, NEW_PASSWORD] },
  verify: { title: "Check your email", button: "Confirm email", fields: [CODE] },
  forgot: { title: "Reset your password", button: "Send code", fields: [EMAIL] },
  reset: { title: "Choose a new password", button: "Save password and sign in", fields: [CODE, NEW_PASSWORD] },
};

export default function AuthPage({ config }) {
  const [view, setView] = useState("signin");
  const [values, setValues] = useState({ name: "", email: "", password: "", code: "" });
  const [note, setNote] = useState({ text: "", ok: false });
  const [busy, setBusy] = useState(false);
  const email = values.email.trim().toLowerCase();

  const go = (next, text = "", ok = false) => {
    setValues((v) => ({ ...v, password: "", code: "" }));
    setNote({ text, ok });
    setView(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setNote({ text: "", ok: false });
    const { name, password, code } = values;
    try {
      if (view === "signin") await call("/auth/login", { email, password });
      else if (view === "signup") {
        const r = await call("/auth/register", { name, email, password });
        if (r.verify) return go("verify");
      } else if (view === "verify") await call("/auth/verify", { email, code });
      else if (view === "forgot") {
        await call("/auth/forgot", { email });
        return go("reset", "If an account exists for this email, a code is on its way.", true);
      } else await call("/auth/reset", { email, code, password });
      location.reload();
    } catch (err) {
      if (err.needs_verification) go("verify", "Confirm your email first. Use the code we sent, or ask for a new one.");
      else setNote({ text: err.message, ok: false });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    try {
      await call("/auth/resend", { email, purpose: view });
      setNote({ text: "A new code is on its way.", ok: true });
    } catch (err) {
      setNote({ text: err.message, ok: false });
    }
  };

  const link = (label, onClick) => <button type="button" className="text-accent hover:underline" onClick={onClick}>{label}</button>;
  const screen = VIEWS[view];
  const noEmail = view === "forgot" && !config.email_enabled;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 !p-7">
        <div className="flex items-center gap-2 text-base">
          <img src="/assets/logo-mark.png" alt="" className="h-8 w-8 object-contain" /><span>Mbunie <b>AI</b></span>
        </div>
        <div>
          <h1 className="text-xl font-semibold">{screen.title}</h1>
          {(view === "verify" || view === "reset") && <p className="mt-1 text-muted">We sent a 6-digit code to <b>{email}</b></p>}
          {view === "signup" && config.free_plan && <p className="mt-1 text-muted">Free plan: {Number(config.free_plan.five_hour).toLocaleString()} tokens every 5 hours</p>}
          {noEmail && <p className="mt-1 text-muted">Ask the administrator to reset your password.</p>}
        </div>

        {screen.fields.map(({ label, ...field }) => (
          <label key={`${view}-${field.name}`} className="block space-y-1.5">
            <span className="text-muted">{label}</span>
            <input className="input" required {...field} value={values[field.name]}
              onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))} />
          </label>
        ))}

        <button className="btn btn-primary w-full" disabled={busy || noEmail}>{busy ? "Please wait…" : screen.button}</button>

        <div className="flex flex-wrap justify-between gap-2">
          {view === "signin" && <>{link("Forgot password?", () => go("forgot"))}{link("Create account", () => go("signup"))}</>}
          {(view === "verify" || view === "reset") && link("Send a new code", resend)}
          {view !== "signin" && link("Back to sign in", () => go("signin"))}
        </div>
        {note.text && <p role="alert" className={note.ok ? "text-ok" : "text-danger"}>{note.text}</p>}
      </form>
      {config.support_email && <a className="text-faint" href={`mailto:${config.support_email}`}>{config.support_email}</a>}
    </div>
  );
}
