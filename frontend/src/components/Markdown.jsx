import { memo, useEffect, useMemo, useRef } from "react";
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/common";
import { marked } from "marked";
import { useToast } from "../context/Toast";
import "highlight.js/styles/github-dark.css";

marked.setOptions({ gfm: true, breaks: true });
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener");
  }
});

/** Model output is untrusted: it is always sanitised before it reaches the page. */
function Markdown({ text, bare }) {
  const ref = useRef(null);
  const toast = useToast();
  const html = useMemo(() => ({ __html: DOMPurify.sanitize(marked.parse(String(text || ""))) }), [text]);

  useEffect(() => {
    ref.current.querySelectorAll("pre > code").forEach((code) => {
      const lang = /language-([\w+-]+)/.exec(code.className)?.[1];
      if (lang && hljs.getLanguage(lang) && !code.dataset.highlighted) hljs.highlightElement(code);
      if (code.parentElement.querySelector("button")) return;
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Copy", className: "copy-code" });
      code.parentElement.prepend(button);
    });
  }, [html]);

  const copyCode = (e) => {
    if (!e.target.classList.contains("copy-code")) return;
    const code = e.target.parentElement.querySelector("code").innerText;
    navigator.clipboard?.writeText(code).then(() => toast("Code copied"), () => toast("Could not copy"));
  };

  return <div ref={ref} className={bare ? "[&>*+*]:mt-1" : "md"} onClick={copyCode} dangerouslySetInnerHTML={html} />;
}

export default memo(Markdown);
