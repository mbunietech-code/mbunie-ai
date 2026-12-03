import { useLocation, useNavigate } from "react-router-dom";
import { useChatActions } from "../context/App";
import { useToast } from "../context/Toast";

/** Deletes at once and offers Undo, which is quicker than asking first. */
export default function useDeleteChat() {
  const { remove } = useChatActions();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  return (id) => {
    const restore = remove(id);
    if (pathname === `/chat/${id}`) navigate("/chat");
    toast("Chat deleted", { label: "Undo", run: restore });
  };
}
