import { useState } from "react";
import { Modal } from "./ui";

/** A dialog around a form. onSubmit receives a copy of the edited values. */
export default function FormModal({ title, initial, submit = "Save", onSubmit, onClose, children, extra }) {
  const [values, setValues] = useState(initial);
  const bind = (key) => ({ value: values[key] ?? "", onChange: (e) => setValues((v) => ({ ...v, [key]: e.target.value })) });
  const check = (key) => ({ checked: !!values[key], onChange: (on) => setValues((v) => ({ ...v, [key]: on })) });
  return (
    <Modal title={title} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(values); onClose(); }}>
        {extra}
        {children(bind, check)}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary">{submit}</button>
        </div>
      </form>
    </Modal>
  );
}

export function Label({ text, hint, children }) {
  return <label className="block space-y-1.5"><span>{text} {hint && <small className="text-faint">{hint}</small>}</span>{children}</label>;
}
