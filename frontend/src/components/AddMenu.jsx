import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import Icon from "./Icon";
import { Menu, MenuItem } from "./ui";

/** The "Add" button of the Code message box. Folder and .zip entries appear when `onProject` is given. */
export default function AddMenu({ onFiles, onProject, onPath, up }) {
  const navigate = useNavigate();
  const files = useRef(null);
  const folder = useRef(null);
  const zip = useRef(null);
  const take = (use) => (e) => {
    const list = [...e.target.files];
    e.target.value = "";
    if (list.length) use(list);
  };
  return (
    <>
      <input ref={files} type="file" multiple hidden onChange={take(onFiles)} />
      {onProject && <input ref={folder} type="file" webkitdirectory="" multiple hidden onChange={take((list) => onProject({ folder: list }))} />}
      {onProject && <input ref={zip} type="file" accept=".zip,application/zip" hidden onChange={take((list) => onProject({ zip: list[0] }))} />}
      <Menu className={`left-0 w-72 ${up ? "bottom-full mb-1" : "top-full mt-1"}`}
        button={({ open, toggle }) => (
          <button type="button" className="pill" onClick={toggle} aria-haspopup="menu" aria-expanded={open}><Icon name="plus" className="h-3.5 w-3.5" />Add</button>
        )}>
        {(close) => {
          const item = (icon, label, hint, run) => (
            <MenuItem icon={icon} onClick={() => { run(); close(); }}><span><b className="block font-medium">{label}</b><small className="text-faint">{hint}</small></span></MenuItem>
          );
          return (
            <>
              {item("file", "Files or images", "Send them with this message", () => files.current.click())}
              {onProject && item("folder", "Folder", "Upload it as a new project", () => folder.current.click())}
              {onProject && item("archive", ".zip file", "Upload it as a new project", () => zip.current.click())}
              {onProject && item("branch", "Git repository", "Clone it from a link", () => navigate("/projects"))}
              {onPath && item("terminal", "Folder on the server", "Work on it in place, by its path", onPath)}
            </>
          );
        }}
      </Menu>
    </>
  );
}
