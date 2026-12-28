import { useImperativeHandle, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  ChevronDown,
  ClipboardPaste,
  CornerDownLeft,
  Eraser,
  Send,
  Square,
} from "lucide-react";
import {
  bytesToFormatString,
  parseInputToBytes,
  parseReportId,
  formatByte,
  formatPattern,
  parsePattern,
  type Format,
} from "@/utils/ByteArrayToStringUtils";
import { CopyBytes, Expand, FormatSwitch, Separator, Toggle, type ExpandProps } from "./Controls";
import { operations, type Command, type Operation } from "@/hid/commands";
import { describeCommand, hexId, type ReportInfo } from "@/hid/descriptors";
import { useCommandRunner } from "../useCommandRunner";
import type { ReportTarget } from "./HIDDeviceInfo";
import { useByteFormatting } from "../useByteFormatting";
import { usePaneBounds } from "../useSplitSize";
import ReportPreview from "./ReportPreview";
import CommandLibrary from "./CommandLibrary";
import LoopSettings from "./LoopSettings";

function validate<T>(parse: () => T) {
  try {
    return { value: parse(), error: "" };
  } catch (error) {
    return { value: null, error: error instanceof Error ? error.message : "Invalid input." };
  }
}

export interface EditorHandle {
  select: (target: ReportTarget) => void;
}

export default function SendHIDPanel({
  ref,
  commandSlot,
  onReveal,
  reports,
  device,
  expanded,
  onExpand,
}: ExpandProps & {
  device: HIDDevice | null;
  ref: Ref<EditorHandle>;
  commandSlot: HTMLDivElement | null;
  onReveal?: () => void;
  reports: ReportInfo[];
}) {
  const [format, setFormat] = useState<Format>("hex");
  const [separator, setSeparator] = useState(" ");
  const [reportId, setReportId] = useState("00");
  const [draft, setDraft] = useState("");
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [lastValid, setLastValid] = useState<Uint8Array>(new Uint8Array());
  const [operation, setOperation] = useState<Operation>("output");
  const [check, setCheck] = useState(false);
  const [responseId, setResponseId] = useState("");
  const [timeout, setTimeoutMs] = useState("1000");
  const runner = useCommandRunner(device, format);
  const { sending, progress, message, setMessage } = runner;
  const reading = operation === "feature-read";
  const [loop, setLoop] = useState(false);
  const [folded, setFolded] = useState(false);
  const [timing, setTiming] = useState({ count: "10", interval: "500", duration: "5000" });
  const [expected, setExpected] = useState("");
  const editorBounds = usePaneBounds();
  const id = validate(() => parseReportId(reportId, format));
  const payload = validate(() => parseInputToBytes(draft, format, separator));
  // Only the preview may reuse earlier bytes. Sending always checks the current draft.
  const previewBytes = composing ? lastValid : (payload.value ?? lastValid);
  const preview = bytesToFormatString(previewBytes, format, separator);
  const input = useByteFormatting(draft, payload.value ? preview : null, composing, setDraft);
  const editor = input.ref;
  const response = validate(() => parsePattern(expected, format, separator));
  const replyId = validate(() => (responseId.trim() ? parseReportId(responseId, format) : null));
  const checking = loop || check;
  const validTimeout = /^\d+$/.test(timeout) && +timeout > 0 && +timeout <= 2147483647;
  const validTiming =
    Object.values(timing).every((v) => /^\d+$/.test(v) && +v > 0 && Number.isSafeInteger(+v)) &&
    +timing.interval <= 2147483647;
  const valid =
    !composing &&
    !id.error &&
    (reading || !payload.error) &&
    (!loop || validTiming) &&
    (!checking || (validTimeout && !response.error && (reading || !replyId.error)));
  const ready = !!device && !sending && valid;
  const command: Command | null =
    valid && id.value !== null
      ? {
          operation,
          reportId: id.value,
          data: reading ? [] : Array.from(payload.value ?? []),
          count: loop ? +timing.count : 1,
          intervalMs: loop ? +timing.interval : 0,
          timeoutMs: checking ? +timeout : 1000,
          responseId: checking && !reading ? replyId.value : null,
          expected: checking ? (response.value ?? []) : [],
        }
      : null;
  const hint =
    device && id.value !== null
      ? describeCommand(reports, {
          operation,
          reportId: id.value,
          data: previewBytes,
          responseId: checking ? replyId.value : null,
          expected: checking ? (response.value ?? []) : [],
        })
      : null;
  const payloadError = editing === "payload" || composing ? "" : payload.error;
  const idError = editing === "reportId" ? "" : id.error;
  const timingError =
    loop && editing !== "timing" && !validTiming ? "Enter a positive count, interval and duration." : "";
  const responseError =
    checking && editing !== "expected" && response.error ? "Expected response · " + response.error : "";
  const replyError = checking && !reading && editing !== "replyId" && replyId.error;
  const timeoutError = checking && editing !== "timeout" && !validTimeout;
  const settingsError =
    idError ||
    timingError ||
    responseError ||
    (replyError && "Reply ID · " + replyError) ||
    (timeoutError && "Timeout must be between 1 and 2147483647 ms.");
  const warning = editing !== "reportId" && hint?.warning;
  const readback = runner.readback?.reportId === id.value ? runner.readback : null;
  const raw = readback && bytesToFormatString(readback.bytes, format, separator);
  const sendLabel = loop
    ? "Start loop"
    : reading
      ? "Read feature"
      : operation === "feature-write"
        ? "Write feature"
        : "Send";

  useImperativeHandle(ref, () => ({
    select({ action, id }) {
      if (sending) return;
      if (action === "input") {
        setFolded(false);
        if (reading) setOperation("output");
        setCheck(true);
        setResponseId(formatByte(id, format));
      } else {
        setOperation(action);
        setReportId(formatByte(id, format));
      }
      setMessage("");
    },
  }));

  function editDraft(value: string) {
    if (!composing && payload.value) setLastValid(payload.value);
    setDraft(value);
    setMessage("");
  }

  function loadCommand(saved: Command) {
    onReveal?.();
    setFolded(false);
    const repeat = saved.intervalMs > 0;
    const interval = repeat ? saved.intervalMs : 500;
    setOperation(saved.operation);
    setReportId(formatByte(saved.reportId, format));
    setDraft(bytesToFormatString(Uint8Array.from(saved.data), format, separator));
    setLoop(repeat);
    setTiming({
      count: String(saved.count),
      interval: String(interval),
      duration: String(interval * saved.count),
    });
    setCheck(
      !repeat && (saved.responseId !== null || saved.expected.length > 0 || saved.timeoutMs !== 1000),
    );
    setResponseId(saved.responseId === null ? "" : formatByte(saved.responseId, format));
    setExpected(formatPattern(saved.expected, format, separator));
    setTimeoutMs(String(saved.timeoutMs));
    setMessage("");
  }

  function changeFormat(next: Format) {
    if (next === format) return;
    if (
      id.value === null ||
      (!reading && !payload.value) ||
      (checking && (!response.value || (!reading && replyId.error)))
    ) {
      return;
    }
    const nextSeparator = next === "dec" && !separator ? " " : separator;
    setSeparator(nextSeparator);
    setReportId(bytesToFormatString(Uint8Array.of(id.value), next));
    if (payload.value) setDraft(bytesToFormatString(payload.value, next, nextSeparator));
    if (replyId.value !== null) setResponseId(formatByte(replyId.value, next));
    if (response.value) setExpected(formatPattern(response.value, next, nextSeparator));
    setFormat(next);
    setMessage("");
  }

  function changeSeparator(next: string) {
    if (payload.value) setDraft(bytesToFormatString(payload.value, format, next));
    if (response.value) setExpected(formatPattern(response.value, format, next));
    setSeparator(next);
  }

  async function paste() {
    const field = editor.current;
    if (!field) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    try {
      const text = await navigator.clipboard.readText();
      field.focus();
      field.setRangeText(text, start, end, "end");
      editDraft(field.value);
    } catch {
      field.focus();
      setMessage("Clipboard access unavailable. Paste with Ctrl or ⌘ + V.");
    }
  }

  async function send() {
    if (!ready || !command) return;
    await runner.execute([{ name: "Manual", command }], false, loop);
  }

  return (
    <section
      id="send-panel"
      className="panel sender"
      aria-label="Send report"
      onFocusCapture={(event) => setEditing(event.target.getAttribute("name"))}
      onBlurCapture={() => setEditing(null)}
    >
      <div className="panel-head">
        {commandSlot &&
          onReveal &&
          sending &&
          createPortal(
            <button
              aria-label="Stop"
              className="btn active-stop"
              title="Stop current run"
              onClick={runner.stop}
            >
              <Square />
              Stop
            </button>,
            commandSlot,
          )}
        <h2>
          <ArrowUpRight size={20} />
          <span className="operation-picker">
            <select
              aria-label="Report operation"
              value={operation}
              disabled={sending}
              onChange={(e) => {
                setOperation(e.target.value as Operation);
                setMessage("");
              }}
            >
              {Object.entries(operations).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </span>
        </h2>
        <div className="settings">
          <label className="field">
            <span>
              <span className="full-label">Report </span>ID
            </span>
            <input
              name="reportId"
              aria-label="Report ID"
              aria-invalid={!!idError}
              aria-describedby={idError ? "send-status" : undefined}
              value={reportId}
              disabled={sending}
              onFocus={(e) => e.target.select()}
              spellCheck={false}
              autoComplete="off"
              inputMode={format === "dec" ? "numeric" : "text"}
              onChange={(e) => {
                setReportId(e.target.value);
                setMessage("");
              }}
            />
          </label>
          <div className="field">
            <span className="separator-caption">Separator</span>
            <Separator
              scope="Send"
              format={format}
              value={separator}
              onChange={changeSeparator}
              disabled={sending}
            />
          </div>
        </div>
        <FormatSwitch label="Send format" value={format} onChange={changeFormat} disabled={sending} />
        <CommandLibrary
          slot={commandSlot}
          command={command}
          device={device}
          reports={reports}
          onLoad={loadCommand}
          runner={runner}
        />
        <Expand expanded={expanded} onExpand={onExpand} name="send report" />
      </div>
      {reading ? (
        <div className="panel-body readback">
          <div className="editor-label">
            <strong>Raw feature response</strong>
            <CopyBytes label="Copy feature data" value={raw ?? undefined} />
          </div>
          <p>The first byte may be the report ID. All returned bytes are preserved.</p>
          <code aria-label="Raw feature data">{readback ? raw || "Empty report" : "No result yet"}</code>
          {readback && (
            <span className="muted">
              {hexId(readback.reportId)} · {readback.bytes.length} bytes returned
            </span>
          )}
        </div>
      ) : (
        <div className="panel-body">
          <div className="editor-label">
            <div>
              <label htmlFor="payload">Input</label>
              {hint?.length != null && <span className="expected-size"> · {hint.length} B expected</span>}
            </div>
            <div className="actions">
              <button
                className="format-action"
                disabled={!payload.value?.length || composing || sending}
                onClick={() => {
                  if (preview) setDraft(preview);
                  editor.current?.focus();
                }}
              >
                Format
              </button>
              <button
                className="text-action"
                onClick={() => void paste()}
                disabled={sending}
                onMouseDown={(e) => e.preventDefault()}
              >
                <ClipboardPaste />
                Paste
              </button>
              <button
                className="icon-button"
                title="Clear data"
                aria-label="Clear data"
                disabled={sending || !draft}
                onClick={() => {
                  setDraft("");
                  setMessage("");
                  editor.current?.focus();
                }}
              >
                <Eraser />
              </button>
            </div>
          </div>
          <div ref={editorBounds.ref} className="editor-split">
            <div className="editor" data-invalid={!!payloadError}>
              <textarea
                id="payload"
                name="payload"
                {...input}
                rows={4}
                value={draft}
                readOnly={sending}
                aria-invalid={!!payloadError}
                aria-describedby={payloadError ? "payload-error" : undefined}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                placeholder={format === "hex" ? "01 02 0A FF" : "1 2 10 255"}
                onCompositionStart={() => {
                  if (payload.value) setLastValid(payload.value);
                  setComposing(true);
                }}
                onCompositionEnd={() => setComposing(false)}
                onChange={(e) => editDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    (e.ctrlKey || e.metaKey) &&
                    !e.nativeEvent.isComposing &&
                    !e.repeat
                  ) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
            </div>
            <ReportPreview
              value={preview}
              valid={!!payload.value && !composing}
              count={previewBytes.length}
              error={payloadError}
              available={editorBounds.height}
            />
          </div>
        </div>
      )}
      {checking && !folded && (
        <LoopSettings
          loop={loop}
          reading={reading}
          responseId={responseId}
          onResponseId={(value) => {
            setResponseId(value);
            setMessage("");
          }}
          timeout={timeout}
          onTimeout={(value) => {
            setTimeoutMs(value);
            setMessage("");
          }}
          idInvalid={!!replyError}
          timeoutInvalid={timeoutError}
          timing={timing}
          onChange={(value) => {
            setTiming(value);
            setMessage("");
          }}
          expected={expected}
          formatted={response.value && formatPattern(response.value, format, separator)}
          onExpected={(value) => {
            setExpected(value);
            setMessage("");
          }}
          format={format}
          disabled={sending}
          invalid={!!responseError}
        />
      )}
      <div className="panel-foot">
        <Toggle
          label="Loop"
          checked={loop}
          disabled={sending}
          onChange={(value) => {
            setLoop(value);
            setFolded(false);
            setMessage("");
          }}
        />
        {!loop && (
          <Toggle
            label="Check"
            checked={check}
            disabled={sending}
            onChange={(v) => {
              setCheck(v);
              setFolded(false);
              setMessage("");
            }}
          />
        )}
        {checking && (
          <button
            className="icon-button fold-settings"
            aria-label={folded ? "Expand settings" : "Collapse settings"}
            title={folded ? "Show active settings" : "Hide settings without disabling them"}
            aria-expanded={!folded}
            onClick={() => setFolded(!folded)}
          >
            <ChevronDown />
          </button>
        )}
        <div
          id="send-status"
          role="status"
          data-invalid={!!settingsError}
          data-warning={!!warning && !message}
          title={settingsError || message || warning || undefined}
        >
          {settingsError ||
            message ||
            progress ||
            warning ||
            (checking &&
              folded &&
              (loop ? timing.count + " × " + timing.interval + " ms" : "Check · " + timeout + " ms"))}
        </div>
        {sending ? (
          <button className="btn primary" onClick={runner.stop}>
            <Square />
            Stop
          </button>
        ) : (
          <button
            className="btn primary send"
            onClick={() => void send()}
            disabled={!ready}
            aria-label={sendLabel}
            title={!device ? "Connect a device first" : hint?.warning || sendLabel}
          >
            <Send />
            {sendLabel}
            {!reading && (
              <kbd>
                {/Mac/.test(navigator.platform) ? "⌘" : "Ctrl"}
                <CornerDownLeft />
              </kbd>
            )}
          </button>
        )}
      </div>
    </section>
  );
}
