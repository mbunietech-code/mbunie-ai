import { useState } from "react";
import { useApp } from "../context/App";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Field, PageHeader, Section } from "../components/ui";

export default function PersonalizationPage() {
  const { settings, saveSettings } = useApp();
  const [fact, setFact] = useState("");
  const memory = settings.memory.filter(Boolean);
  const remember = (e) => {
    e.preventDefault();
    if (!fact.trim()) return;
    saveSettings({ memory: [...memory, fact.trim()] });
    setFact("");
  };
  return (
    <Page>
      <PageHeader title="Personalization">How Mbunie AI looks and how it answers you.</PageHeader>
      <Section title="Appearance">
        <Field label="Theme" hint="You can also switch with the button at the top right">
          <div className="flex gap-1 rounded-lg border border-line p-1">
            {["system", "light", "dark"].map((t) => <button key={t} aria-pressed={settings.theme === t} onClick={() => saveSettings({ theme: t })} className={`rounded-md px-3 py-1 capitalize ${settings.theme === t ? "bg-hover text-ink" : "text-muted"}`}>{t}</button>)}
          </div>
        </Field>
      </Section>
      <Section title="Custom instructions">
        <Field column label="What should Mbunie AI know about how you like answers?" hint="Used in every chat and task">
          <textarea className="input" rows="4" aria-label="Custom instructions" value={settings.instructions} onChange={(e) => saveSettings({ instructions: e.target.value })} placeholder="Reply in Swahili. Keep answers short. I am a web developer." />
        </Field>
      </Section>
      <Section title="Memory">
        <Field column label="Facts Mbunie AI remembers about you">
          <ul className="space-y-1">
            {!memory.length && <li className="text-faint">Nothing remembered yet</li>}
            {memory.map((m, i) => <li key={i} className="flex items-center gap-2"><span className="min-w-0 flex-1 break-words">{m}</span><button className="icon-btn" aria-label="Forget" onClick={() => saveSettings({ memory: memory.filter((_, j) => j !== i) })}><Icon name="x" /></button></li>)}
          </ul>
          <form onSubmit={remember} className="flex gap-2"><input className="input" aria-label="New fact" value={fact} onChange={(e) => setFact(e.target.value)} placeholder="e.g. I live in Dar es Salaam" /><button className="btn">Remember</button></form>
        </Field>
      </Section>
    </Page>
  );
}
