import { createContext, useCallback, useContext, useRef, useState } from "react";

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [message, setMessage] = useState(null);
  const timer = useRef();
  /** toast(text) or toast(text, { label, run }) for a button such as Undo. */
  const toast = useCallback((text, action) => {
    clearTimeout(timer.current);
    setMessage({ text, action });
    timer.current = setTimeout(() => setMessage(null), action ? 6000 : 2800);
  }, []);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      {message && (
        <div role="status" className="rise fixed bottom-5 left-1/2 z-50 flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-4 rounded-lg border border-edge bg-raised px-4 py-2.5 shadow-xl">
          {message.text}
          {message.action && <button className="font-semibold text-accent" onClick={() => { message.action.run(); setMessage(null); }}>{message.action.label}</button>}
        </div>
      )}
    </ToastContext.Provider>
  );
}
