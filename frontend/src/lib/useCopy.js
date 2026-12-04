import { useCallback } from "react";
import { useToast } from "../context/Toast";

export default function useCopy() {
  const toast = useToast();
  return useCallback((text, done = "Copied") => {
    if (!navigator.clipboard) return toast("Could not copy");
    navigator.clipboard.writeText(text).then(() => toast(done), () => toast("Could not copy"));
  }, [toast]);
}
