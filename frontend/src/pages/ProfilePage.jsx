import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useApp } from "../context/App";
import { useToast } from "../context/Toast";
import { call } from "../lib/http";
import useLogout from "../lib/useLogout";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Avatar, Badge, Field, Section, UsageBars } from "../components/ui";

export default function ProfilePage() {
  const { me, setMe } = useApp();
  const toast = useToast();
  const logout = useLogout();
  const [name, setName] = useState(me?.user.name || "");
  const [password, setPassword] = useState({ current: "", new: "" });
  if (!me) return <Navigate to="/chat" replace />;
  const user = me.user;

  const saveName = async (e) => {
    e.preventDefault();
    try { setMe(await call("/auth/profile", { name })); toast("Name saved"); }
    catch (err) { toast(err.message); }
  };
  const savePassword = async (e) => {
    e.preventDefault();
    try { await call("/auth/password", password); setPassword({ current: "", new: "" }); toast("Password changed"); }
    catch (err) { toast(err.message); }
  };
  const secret = (key, props) => <input className="input" type="password" required value={password[key]} onChange={(e) => setPassword((p) => ({ ...p, [key]: e.target.value }))} {...props} />;

  return (
    <Page>
      <div className="flex items-center gap-4">
        <Avatar name={user.name} className="h-16 w-16 text-xl" />
        <div className="min-w-0"><h1 className="truncate text-2xl font-semibold">{user.name}</h1><p className="text-muted">{user.email} · {user.role === "superadmin" ? <Badge tone="running">Superadmin</Badge> : "Member"}</p></div>
      </div>
      <Section title="Usage limits">
        <Field label="Plan" hint="Every reply uses tokens: the words you send plus the words the model writes"><b>{me.usage?.plan}</b></Field>
        <Field column><UsageBars usage={me.usage} /></Field>
        {!me.usage?.unlimited && <Field label="Need more?" hint="The 5-hour limit starts with your first message; the weekly limit resets every Tuesday at 00:00 (EAT)"><Link to="/upgrade" className="btn btn-primary"><Icon name="rocket" />Upgrade plan</Link></Field>}
      </Section>
      <Section title="Account">
        <form onSubmit={saveName}><Field label="Name"><div className="flex gap-2"><input className="input" required maxLength="80" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn">Save</button></div></Field></form>
        <Field label="Email"><span>{user.email}</span></Field>
        <Field label="Member since"><span>{new Date(user.created * 1000).toLocaleDateString()}</span></Field>
      </Section>
      <Section title="Password">
        <form onSubmit={savePassword}>
          <Field column>
            <div className="grid gap-3 sm:grid-cols-2">
              {secret("current", { placeholder: "Current password", "aria-label": "Current password", autoComplete: "current-password" })}
              {secret("new", { placeholder: "New password (8+ characters)", "aria-label": "New password", autoComplete: "new-password", minLength: 8 })}
            </div>
            <div><button className="btn">Change password</button></div>
          </Field>
        </form>
      </Section>
      <Section><Field label="Sign out of Mbunie AI on this device"><button className="btn text-danger" onClick={logout}><Icon name="logout" />Log out</button></Field></Section>
    </Page>
  );
}
