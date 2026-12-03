import { createContext, useCallback, useContext, useRef, useState } from "react";

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [message, setMessage] = useState("");
  const timer = useRef();
  const toast = useCallback((text) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(""), 2800);
  }, []);
  return (
    <ToastContext.Provider value={toast}>
      {children}
      {message && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-edge bg-raised px-4 py-2.5 shadow-xl">
          {message}
        </div>
      )}
    </ToastContext.Provider>
  );
}
