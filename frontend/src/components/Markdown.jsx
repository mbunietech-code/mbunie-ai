import { memo, useEffect, useMemo, useRef } from "react";
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/common";
import { marked } from "marked";
import { useToast } from "../context/Toast";

marked.setOptions({ gfm: true, breaks: true });
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener");
  }
});

/** Model output is untrusted: it is always sanitised before it reaches the page. */
function Markdown({ text }) {
  const ref = useRef(null);
  const toast = useToast();
  const html = useMemo(() => ({ __html: DOMPurify.sanitize(marked.parse(String(text || ""))) }), [text]);

  useEffect(() => {
    ref.current.querySelectorAll("pre > code").forEach((code) => {
      const lang = /language-([\w+-]+)/.exec(code.className)?.[1];
      if (lang && hljs.getLanguage(lang) && !code.dataset.highlighted) hljs.highlightElement(code);
      code.parentElement.title = "Double-click to copy";
    });
  }, [html]);

  const copyCode = (e) => {
    const pre = e.target.closest("pre");
    if (pre) navigator.clipboard?.writeText(pre.innerText).then(() => toast("Code copied"), () => toast("Could not copy"));
  };

  return <div ref={ref} className="md" onDoubleClick={copyCode} dangerouslySetInnerHTML={html} />;
}

export default memo(Markdown);
