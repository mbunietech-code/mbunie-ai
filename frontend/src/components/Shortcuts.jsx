import { Modal } from "./ui";

const ROWS = [
  ["Command palette", "Ctrl K"], ["New task or chat", "N"], ["Focus the message box", "/"], ["Send", "Enter"], ["New line", "Shift Enter"],
  ["Slash commands (Code)", "/ at start"], ["Mention a file (Code)", "@"], ["Toggle sidebar", "Ctrl B"], ["Stop reply or task, close dialog", "Esc"], ["Show shortcuts", "?"],
];

export default function Shortcuts({ onClose }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose}>
      <dl className="divide-y divide-line">
        {ROWS.map(([label, keys]) => <div key={label} className="flex justify-between gap-3 py-2"><dt>{label}</dt><dd><kbd className="rounded border border-edge px-1.5 py-0.5 font-mono text-xs">{keys}</kbd></dd></div>)}
      </dl>
      <div className="flex justify-end"><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
