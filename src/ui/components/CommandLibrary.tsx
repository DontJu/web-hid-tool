import { useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Download,
  ListOrdered,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { operations, type Command } from "@/hid/commands";
import { describeCommand, hexId, type ReportInfo } from "@/hid/descriptors";
import { parseLibrary, type Library, type Step } from "@/hid/library";
import { bytesToFormatString, formatPattern } from "@/utils/ByteArrayToStringUtils";
import { downloadText } from "@/utils/files";
import type { useCommandRunner } from "../useCommandRunner";

const key = "hid-commands-v1";

function readLibrary(): Library {
  try {
    const text = localStorage.getItem(key);
    if (text) return parseLibrary(text);
  } catch {
    /* Storage may be disabled. Report errors when saving. */
  }
  return { version: 1, commands: [], queue: [] };
}

function Description({ command }: { command: Command }) {
  return (
    <div className="cmd-summary">
      <span>
        {operations[command.operation]} · {hexId(command.reportId)} · {command.count}×
      </span>
      {command.data.length > 0 && (
        <code>{bytesToFormatString(Uint8Array.from(command.data), "hex")}</code>
      )}
      {(command.responseId !== null || command.expected.length > 0) && (
        <span>
          Expect {command.responseId === null ? "" : hexId(command.responseId) + " · "}
          {formatPattern(command.expected, "hex") || "Any data"} · {command.timeoutMs} ms
        </span>
      )}
    </div>
  );
}

export default function CommandLibrary({
  command,
  slot,
  device,
  reports,
  onLoad,
  runner,
}: {
  command: Command | null;
  slot: HTMLDivElement | null;
  device: HIDDevice | null;
  reports: ReportInfo[];
  onLoad: (command: Command) => void;
  runner: ReturnType<typeof useCommandRunner>;
}) {
  const [library, setLibrary] = useState(readLibrary);
  const [incoming, setIncoming] = useState<Library | null>(null);
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"saved" | "queue">("saved");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const { results, sending, mode } = runner;
  const byName = new Map(library.commands.map((item) => [item.name, item]));
  const steps = library.queue.map((label) => byName.get(label)!);
  const running = mode === "queue";
  const visible = library.commands.filter((item) => {
    const description = [
      item.name,
      operations[item.command.operation],
      hexId(item.command.reportId),
    ].join(" ");
    return description.toLowerCase().includes(search.trim().toLowerCase());
  });

  function save(next: Library) {
    setLibrary(next);
    runner.clearResults();
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setError("");
    } catch {
      setError("Browser storage unavailable. Export this library to keep it.");
    }
  }

  function storeCommand() {
    if (!name.trim() || !command) return;
    const item = { name: name.trim(), command };
    const commands = library.commands.filter((saved) => saved.name !== item.name);
    save({ ...library, commands: [...commands, item] });
    setName("");
    setSearch("");
  }
  function move(i: number, change: number) {
    const queue = [...library.queue];
    const [entry] = queue.splice(i, 1);
    queue.splice(i + change, 0, entry);
    save({ ...library, queue });
  }
  function load(item: Step) {
    onLoad(item.command);
    dialog.current?.close();
  }
  async function importFile(source: File) {
    setIncoming(null);
    try {
      const parsed = parseLibrary(await source.text());
      setIncoming(parsed);
      setError("");
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Invalid JSON. Check the command file."
          : e instanceof Error
            ? e.message
            : "Cannot open file.",
      );
    }
  }

  useEffect(() => {
    if (!dialog.current?.open) return;
    dialog.current.querySelector("[data-active-step=true]")?.scrollIntoView({ block: "nearest" });
  }, [results]);

  useEffect(() => {
    function openLibrary(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !event.altKey &&
        !event.isComposing &&
        !event.repeat &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        if (running) setTab("queue");
        dialog.current?.showModal();
      }
    }
    document.addEventListener("keydown", openLibrary);
    return () => document.removeEventListener("keydown", openLibrary);
  }, [running]);

  return (
    <>
      {slot &&
        createPortal(
          <button
            className="commands-trigger"
            title="Commands and queue"
            aria-label="Commands"
            onClick={() => {
              if (running) setTab("queue");
              dialog.current?.showModal();
            }}
          >
            <Bookmark />
            <span>Commands</span>
            {running ? (
              <span className="queue-count">{runner.progress}</span>
            ) : steps.length ? (
              <span className="queue-count">{steps.length}</span>
            ) : (
              <kbd>{/Mac/.test(navigator.platform) ? "⌘" : "Ctrl "}K</kbd>
            )}
          </button>,
          slot,
        )}
      {createPortal(
        <dialog
          className="library"
          ref={dialog}
          aria-labelledby="commands-title"
          onClick={(event) => {
            if (event.target === dialog.current) dialog.current.close();
          }}
          onClose={() => {
            setIncoming(null);
            setSearch("");
            setTab("saved");
          }}
        >
          <div className="library-body" data-tab={tab}>
            <div className="panel-head">
              <h2 id="commands-title">
                <Bookmark size={18} />
                Commands
              </h2>
              <button className="text-action" onClick={() => file.current?.click()} disabled={sending}>
                <Upload />
                Import
              </button>
              <input
                ref={file}
                type="file"
                hidden
                accept=".json,application/json"
                aria-label="Import commands"
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  event.target.value = "";
                  if (selected) void importFile(selected);
                }}
              />
              <button
                className="text-action"
                aria-label="Export commands"
                disabled={!library.commands.length}
                onClick={() => downloadText("hid-commands.json", JSON.stringify(library, null, 2))}
              >
                <Download />
                Export
              </button>
              <button
                className="icon-button"
                aria-label="Close commands"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </div>
            {error && (
              <p className="library-error" role="alert">
                {error}
              </p>
            )}
            {incoming && (
              <div className="incoming">
                Replace local commands with {incoming.commands.length} imported commands and{" "}
                {incoming.queue.length} steps?
                <button className="btn" onClick={() => setIncoming(null)}>
                  Cancel
                </button>
                <button
                  className="btn primary"
                  disabled={sending}
                  onClick={() => {
                    save(incoming);
                    setSearch("");
                    setIncoming(null);
                  }}
                >
                  Replace library
                </button>
              </div>
            )}
            <div className="library-tabs" role="group" aria-label="Command views">
              <button aria-pressed={tab === "saved"} onClick={() => setTab("saved")}>
                Saved <span className="count">{library.commands.length}</span>
              </button>
              <button aria-pressed={tab === "queue"} onClick={() => setTab("queue")}>
                Queue <span className="count">{steps.length}</span>
              </button>
            </div>
            <div className="library-columns">
              <section aria-label="Saved commands">
                <h3>
                  Saved commands <span className="count">{library.commands.length}</span>
                </h3>
                <form
                  className="save-command"
                  onSubmit={(event) => {
                    event.preventDefault();
                    storeCommand();
                  }}
                >
                  <input
                    value={name}
                    disabled={sending}
                    aria-label="Command name"
                    placeholder="Command name"
                    onChange={(e) => setName(e.target.value)}
                  />
                  <button className="btn" disabled={sending || !command || !name.trim()}>
                    {byName.has(name.trim()) ? "Update command" : "Save command"}
                  </button>
                </form>
                {!command && <p className="muted">Fix the input before saving this command.</p>}
                {!!library.commands.length && (
                  <label className="cmd-search">
                    <Search size={15} />
                    <input
                      type="search"
                      aria-label="Search commands"
                      placeholder="Search name, operation or ID"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                )}
                <div className="command-list">
                  {!visible.length && (
                    <div className="cmd-empty">
                      <Bookmark size={20} />
                      <strong>{search ? "No matches" : "No saved commands"}</strong>
                      <p>
                        {search
                          ? "Try another name or report ID."
                          : "Name your current editor settings to reuse them."}
                      </p>
                    </div>
                  )}
                  {visible.map((item) => (
                    <div key={item.name} className="command-item">
                      <div className="cmd-title">
                        <strong>{item.name}</strong>
                        <button
                          className="text-action"
                          aria-label={"Load " + item.name}
                          disabled={sending}
                          onClick={() => load(item)}
                        >
                          Load
                        </button>
                        <button
                          className="icon-button"
                          title="Add to queue"
                          aria-label={"Queue " + item.name}
                          disabled={sending}
                          onClick={() => save({ ...library, queue: [...library.queue, item.name] })}
                        >
                          <Plus />
                        </button>
                        <button
                          className="icon-button"
                          title="Delete command"
                          aria-label={"Delete " + item.name}
                          disabled={sending}
                          onClick={() => {
                            if (window.confirm("Delete " + item.name + " and its queued steps?"))
                              save({
                                ...library,
                                commands: library.commands.filter((c) => c !== item),
                                queue: library.queue.filter((n) => n !== item.name),
                              });
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                      <Description command={item.command} />
                    </div>
                  ))}
                </div>
              </section>
              <section aria-label="Command queue">
                <h3>
                  Queue <span className="count">{steps.length}</span>
                </h3>
                {!!steps.length && (
                  <p className="muted">
                    {results.length
                      ? "Results for " + runner.runDevice
                      : "Steps run in order and stop at the first failure."}
                  </p>
                )}
                <div className="command-list">
                  {!steps.length && (
                    <div className="cmd-empty">
                      <ListOrdered size={22} />
                      <strong>Queue is empty</strong>
                      <p>Use + beside a saved command to add a step.</p>
                    </div>
                  )}
                  {steps.map((step, index) => {
                    const result = results[index];
                    const warning = device && describeCommand(reports, step.command).warning;
                    return (
                      <div
                        key={index}
                        className="command-item"
                        data-active-step={result?.state === "Running" || result?.state === "Failed"}
                      >
                        <div className="cmd-title">
                          <strong>
                            {index + 1}. {step.name}
                          </strong>
                          <button
                            className="icon-button"
                            aria-label={"Move step " + (index + 1) + " up"}
                            onClick={() => move(index, -1)}
                            disabled={sending || !index}
                          >
                            <ArrowUp />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={"Move step " + (index + 1) + " down"}
                            onClick={() => move(index, 1)}
                            disabled={sending || index === steps.length - 1}
                          >
                            <ArrowDown />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={"Remove step " + (index + 1)}
                            onClick={() =>
                              save({ ...library, queue: library.queue.filter((_, i) => i !== index) })
                            }
                            disabled={sending}
                          >
                            <X />
                          </button>
                        </div>
                        <Description command={step.command} />
                        {warning && <div className="cmd-warning">{warning}</div>}
                        {result && (
                          <div className="step-result" data-result={result.state}>
                            <strong>
                              {!running && result.state === "Pending" ? "Not run" : result.state}
                            </strong>
                            {result.message}
                            {result.reply && (
                              <code>
                                {hexId(result.reply.reportId)} ·{" "}
                                {bytesToFormatString(result.reply.bytes, "hex")}
                              </code>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
            <div className="panel-foot">
              <span className="muted">
                {device ? device.productName || "HID device" : "Connect a device to run"}
                {running ? " · " + runner.progress : ""}
              </span>
              {!running && tab === "saved" && (
                <button
                  className="btn review-queue"
                  disabled={!steps.length || !!incoming}
                  onClick={() => setTab("queue")}
                >
                  Review queue
                </button>
              )}
              {running ? (
                <button className="btn primary" onClick={runner.stop}>
                  Stop queue
                </button>
              ) : (
                <button
                  className="btn primary run-queue"
                  disabled={!device || sending || !steps.length || !!incoming}
                  onClick={() => {
                    setTab("queue");
                    void runner.execute(steps, true);
                  }}
                >
                  Run queue
                </button>
              )}
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
