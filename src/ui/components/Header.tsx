import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Keyboard,
  Moon,
  Sun,
  X,
  PanelsTopLeft,
  Columns2,
  Rows2,
  ChevronDown,
} from "lucide-react";

export type Layout = "auto" | "rows" | "columns";

export default function Header({
  children,
  layout,
  onLayout,
  commandSlot,
}: {
  children: ReactNode;
  layout: Layout;
  onLayout: (layout: Layout) => void;
  commandSlot: (node: HTMLDivElement | null) => void;
}) {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("hid-theme") === "dark";
    } catch {
      return false;
    }
  });
  const [shortcuts, setShortcuts] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const mod = /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.setItem("hid-theme", dark ? "dark" : "light");
    } catch {
      /* Storage is optional. */
    }
  }, [dark]);

  function show(keys: boolean) {
    setShortcuts(keys);
    dialog.current?.showModal();
  }

  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (
        event.isComposing ||
        event.repeat ||
        document.querySelector("dialog[open]") ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (event.key === "?" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        show(true);
      }
    }
    document.addEventListener("keydown", shortcuts);
    return () => document.removeEventListener("keydown", shortcuts);
  }, []);

  return (
    <header className="topbar">
      <div className="shell nav">
        <div className="wordmark">
          <img src="/mark.svg" alt="" />
          HID Tool
        </div>
        {children}
        <nav aria-label="Utilities">
          <div ref={commandSlot} className="command-slot" />
          <div className="divider" />
          <div
            className="layout-picker"
            title={
              "Panel layout · " + { auto: "Automatic", rows: "Stacked", columns: "Side by side" }[layout]
            }
          >
            {layout === "rows" ? <Rows2 /> : layout === "columns" ? <Columns2 /> : <PanelsTopLeft />}
            <ChevronDown />
            <select
              aria-label="Panel layout"
              value={layout}
              onChange={(e) => onLayout(e.target.value as Layout)}
            >
              <option value="auto">Automatic layout</option>
              <option value="rows">Stacked</option>
              <option value="columns">Side by side</option>
            </select>
          </div>
          <button aria-label="Input guide" title="Input guide" onClick={() => show(false)}>
            <BookOpen />
            <span>Input guide</span>
          </button>
          <button title="Keyboard shortcuts" aria-label="Keyboard shortcuts" onClick={() => show(true)}>
            <Keyboard />
            <span>Shortcuts</span>
          </button>

          <button
            className="icon-button"
            title={dark ? "Use light theme" : "Use dark theme"}
            aria-label={dark ? "Use light theme" : "Use dark theme"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </nav>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="guide-title"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="guide">
          <div className="panel-head">
            <h2 id="guide-title">{shortcuts ? "Keyboard shortcuts" : "Input guide"}</h2>
            <button className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          {shortcuts ? (
            <dl>
              {[
                ["Send from report data", mod + " + Enter"],
                ["Open commands", mod + " + K"],
                ["Filter the log", "/"],
                ["Show shortcuts", "?"],
                ["Insert a line break", "Enter"],
                ["Select all in a field", mod + " + A"],
                ["Undo edit", mod + " + Z"],
                ["Move between controls", "Tab"],
                ["Stop a run or restore layout", "Esc"],
                ["Close this window", "Esc"],
              ].map(([label, key]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    <kbd>{key}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="guide-body">
              <h3>Reports</h3>
              <p>
                Choose Output, Read feature or Write feature above the editor. Details shows available
                IDs, fields and lengths. Selecting an ID there never starts a transfer.
              </p>
              <p>
                Enter the ID separately. Use 00 for unnumbered reports. A descriptor warning keeps your
                exact bytes. Feature reads show all returned bytes, including a possible leading ID.
              </p>
              <h3>Hexadecimal</h3>
              <p>Enter pairs of digits or paste a byte array. These all send the same three bytes.</p>
              <pre>{"0102FF\n01 02 FF\n[0x01, 0x02, 0xFF]\n\\x01\\x02\\xFF"}</pre>
              <h3>Decimal</h3>
              <p>
                Enter whole numbers from 0 to 255. Separate bytes with spaces, commas, line breaks or your
                chosen delimiter.
              </p>
              <h3>Input and preview</h3>
              <p>
                Preview keeps the last valid bytes while you type. Complete bytes are grouped after a
                short pause at the end of the field. Move focus away to finish formatting or see input
                errors.
              </p>
              <p>Switching Hex and Dec converts the report ID, data and expected response together.</p>
              <h3>Resizing</h3>
              <p>
                Use Panel layout to switch between automatic, stacked and side-by-side views. Drag between
                Receive and Send to change their proportions. Drag above Preview to share the space within
                Send. Use the arrow keys on either divider or double-click it to reset.
              </p>
              <h3>Check and loop</h3>
              <p>
                Check enables reply settings for a single command. Fold these fields with the chevron to
                keep the settings active while editing. For writes, fill Reply ID or Expected response to
                wait. The first input with that ID must match. A blank ID accepts the first input. Use ??
                for one byte, with an exact total length. Feature reads check the raw response directly.
              </p>
              <p>
                Loop calculates the third timing field from the last two you edit. Timeout limits each
                operation separately. Stop ends the wait and prevents further steps. An issued write may
                still complete.
              </p>
              <h3>Commands</h3>
              <p>
                Open Commands in the top bar to save settings or search by name, operation or report ID.
                Use + to queue a command, then Run queue. Errors stop the run. Import and export include
                the saved commands and their order.
              </p>
              <h3>Logs and recording</h3>
              <p>
                Receive log keeps 1,000 inputs. All traffic keeps 2,000 entries, including requests and
                results. Click an ID to filter it. Scroll up to pause following and choose Latest to
                resume. Click an operation to inspect its request details. The download button exports the
                filtered view. The circle records all new traffic to a local file. Stop recording before
                closing the page to finish saving.
              </p>
            </div>
          )}
        </div>
      </dialog>
    </header>
  );
}
