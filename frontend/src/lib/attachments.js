/* Text files sent along with a Code message. The agent receives their contents as part of the request. */
export const MAX_CHARS = 40000; // all files of one message together: more would not fit the model's memory

export async function readTextFile(file, name) {
  if (file.size > 1048576) throw new Error(`${name} is too large to attach. Upload it as part of a folder or .zip instead.`);
  const text = await file.text();
  if (text.includes("\u0000")) throw new Error(`${name} is not a text file. Upload it as part of a folder or .zip instead.`);
  return { name, text };
}

export function withFiles(prompt, files = []) {
  if (!files.length) return prompt;
  const blocks = files.map((f) => {
    const longest = Math.max(2, ...(f.text.match(/`+/g) || []).map((m) => m.length));
    const fence = "`".repeat(longest + 1);
    return `Attached file \`${f.name}\`:\n${fence}\n${f.text}\n${fence}`;
  });
  return [prompt, ...blocks].filter(Boolean).join("\n\n");
}
