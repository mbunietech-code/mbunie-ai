import { useApp } from "../context/App";
import Icon from "../components/Icon";
import Page from "../components/Page";
import { Badge, Field, PageHeader, Section } from "../components/ui";

const FAQ = [
  ["What are Nova, Baju and Gao?", "Mbunie AI's models. Nova is for everyday chat and coding, Baju is for code, and Gao is for research. Pick one in the model menu under the message box."],
  ["What are tokens?", "Tokens measure how much text the model reads and writes. Each reply uses some. Your balance is shown in the menu at the bottom left."],
  ["Why is a reply slow?", "The models run on Mbunie AI's own computer. A reply can take one to two minutes when the computer is busy."],
  ["Can it make mistakes?", "Yes. Check important facts, numbers and code before you rely on them."],
];

export default function HelpPage() {
  const { about } = useApp();
  return (
    <Page>
      <PageHeader title="Help">Answers to common questions, and how to reach us.</PageHeader>
      <Section title="Questions">
        {FAQ.map(([q, a]) => <details key={q} className="px-5 py-3.5"><summary className="cursor-pointer font-medium">{q}</summary><p className="mt-2 text-muted">{a}</p></details>)}
      </Section>
      <Section title="Get help">
        <Field label="Email support" hint="We usually reply within one working day"><a className="btn" href="mailto:support@mt.co.tz"><Icon name="mail" />support@mt.co.tz</a></Field>
        <Field label="Keyboard shortcuts"><button className="btn" onClick={() => dispatchEvent(new Event("mbunie:shortcuts"))}><Icon name="keyboard" />Show</button></Field>
      </Section>
      <Section title="About">
        <div className="flex items-center gap-3 px-5 py-4"><img src="/assets/logo-mark.png" alt="" className="h-10 w-10 object-contain" /><div><b>{about.name}</b><small className="block text-faint">Models: {(about.models || []).map((m) => m.name).join(", ")}</small></div></div>
        <Field label="Owner"><b>{about.owner}</b></Field>
        <Field label="Developer"><span><b>{about.developer}</b> <span className="text-muted">· under {about.owner}</span></span></Field>
        {(about.models || []).map((m) => <Field key={m.name} label={m.name} hint={m.role}>{m.name === about.default ? <Badge tone="running">Default</Badge> : <span className="text-muted">Runs locally</span>}</Field>)}
      </Section>
    </Page>
  );
}
